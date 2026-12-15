import { createReadStream } from "node:fs"
import { copyFile, link, rm } from "node:fs/promises"
import { join } from "node:path"
import { IMPORTABLE, type SourceFile, type UnityPackageInfo } from "../../shared/types"
import { ZipReader } from "./archive"
import { UserError } from "./errors"
import { extract, safeName } from "./extract"
import type { Library } from "./library"
import { assetPath, placeAsset } from "./placement"
import { extractAsset, listPathnames, packAsset } from "./unitypackage"

const UNSUPPORTED = "この形式のファイルは Unity への導入に非対応です。"

export function unityPackageOf({ inspection }: SourceFile, path: string): UnityPackageInfo {
	const found = inspection.unityPackages.find((p) => p.path === path)
	if (!found) throw new UserError("ファイルが見つかりません。", 404)
	return found
}

export async function unityEntries(lib: Library, file: SourceFile, source: string): Promise<string[]> {
	const { path } = unityPackageOf(file, source)
	const blob = lib.store.blobPath(file.hash)
	return path
		? ZipReader.use(blob, async (zip) => listPathnames(await zip.stream(zip.find(path))))
		: listPathnames(createReadStream(blob))
}

export async function unityFile(lib: Library, file: SourceFile, source: string): Promise<string> {
	const { path } = unityPackageOf(file, source)
	const blob = lib.store.blobPath(file.hash)
	const target = join(await lib.store.tempDir(), safeName(path || file.name))
	if (path) await extract(blob, path, target)
	else await link(blob, target).catch(() => copyFile(blob, target))
	return target
}

export async function assetPackage(lib: Library, file: SourceFile, path: string, source: string): Promise<string> {
	unityPackageOf(file, source)
	if (!IMPORTABLE.test(path)) throw new UserError(UNSUPPORTED)
	const dir = await lib.store.tempDir()
	const blob = lib.store.blobPath(file.hash)
	const pack = source ? join(dir, "source") : blob
	if (source) await extract(blob, source, pack)
	const body = join(dir, "asset")
	const target = join(dir, `${safeName(path)}.unitypackage`)
	const { guid, meta } = await extractAsset(async () => createReadStream(pack), path, body)
	await packAsset(body, target, path, guid, meta)
	return target
}

export interface Placing {
	path: string
	folder: string
	project: string
	overwrite: boolean
}

export async function placeFile(
	lib: Library,
	file: SourceFile,
	{ path, folder, project, overwrite }: Placing,
): Promise<{ to: string; result: Awaited<ReturnType<typeof placeAsset>> }> {
	if (!IMPORTABLE.test(path || file.name)) throw new UserError(UNSUPPORTED)
	const to = assetPath(folder, path || file.name)
	const blob = lib.store.blobPath(file.hash)
	if (!path) return { to, result: await placeAsset(project, blob, to, null, overwrite, lib.dataDir) }
	const dir = await lib.store.tempDir()
	try {
		const body = join(dir, "asset")
		await extract(blob, path, body)
		const meta = await ZipReader.use(blob, async (zip) => {
			const entry = zip.entries.find((e) => e.path === `${path}.meta`)
			return entry ? (await zip.read(entry, 4 * 1024 * 1024)).toString("utf8") : null
		})
		return { to, result: await placeAsset(project, body, to, meta, overwrite, lib.dataDir) }
	} finally {
		await rm(dir, { recursive: true, force: true }).catch(() => {})
	}
}

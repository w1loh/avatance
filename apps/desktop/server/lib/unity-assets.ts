import { randomUUID } from "node:crypto"
import { createReadStream } from "node:fs"
import { copyFile, link, rm } from "node:fs/promises"
import { join } from "node:path"
import type { Readable } from "node:stream"
import {
	CLIP,
	CONTROLLER,
	type ControllerMotions,
	IMPORTABLE,
	MESH,
	MODEL,
	PREFAB,
	type ModelLook,
	type PrefabLook,
	type SourceFile,
	type UnityPackageInfo,
} from "../../shared/types"
import { ZipReader } from "./archive"
import { readControllerMotions } from "./controller"
import { UserError } from "./errors"
import { extract, safeName } from "./extract"
import type { Library } from "./library"
import { readMaterials } from "./looks"
import { assetPath, placeAsset } from "./placement"
import { readPrefabLook } from "./prefab-look"
import { extractAsset, listPathnames, packageParts, packAsset } from "./unitypackage"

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

const packs = new Map<string, { dir: Promise<string>; ready: Promise<string>; users: number; timer?: NodeJS.Timeout }>()
const PACK_KEPT_MS = 60_000

async function withPack<T>(
	lib: Library,
	file: SourceFile,
	source: string,
	use: (read: () => Promise<Readable>) => Promise<T>,
): Promise<T> {
	unityPackageOf(file, source)
	const blob = lib.store.blobPath(file.hash)
	if (!source) return use(async () => createReadStream(blob))
	const key = `${blob}\0${source}`
	let entry = packs.get(key)
	if (!entry) {
		const dir = lib.store.tempDir()
		const ready = dir.then(async (d) => {
			const pack = join(d, "source")
			await extract(blob, source, pack)
			return pack
		})
		entry = { dir, ready, users: 0 }
		packs.set(key, entry)
	}
	const current = entry
	current.users++
	clearTimeout(current.timer)
	try {
		const pack = await current.ready.catch((error: unknown) => {
			if (packs.get(key) === current) packs.delete(key)
			throw error
		})
		return await use(async () => createReadStream(pack))
	} finally {
		if (--current.users === 0) {
			const drop = async () => {
				if (packs.get(key) === current) packs.delete(key)
				await rm(await current.dir, { recursive: true, force: true }).catch(() => {})
			}
			if (packs.get(key) === current) current.timer = setTimeout(drop, PACK_KEPT_MS).unref()
			else void drop()
		}
	}
}

export async function inTempDir<T>(lib: Library, run: (dir: string) => Promise<T>): Promise<T> {
	const dir = await lib.store.tempDir()
	try {
		return await run(dir)
	} catch (error) {
		await rm(dir, { recursive: true, force: true }).catch(() => {})
		throw error
	}
}

export async function assetPackage(lib: Library, file: SourceFile, path: string, source: string): Promise<string> {
	if (!IMPORTABLE.test(path)) throw new UserError(UNSUPPORTED)
	return withPack(lib, file, source, (read) =>
		inTempDir(lib, async (dir) => {
			const body = join(dir, "asset")
			const target = join(dir, `${safeName(path)}.unitypackage`)
			const { guid, meta } = await extractAsset(read, path, body)
			await packAsset(body, target, path, guid, meta)
			return target
		}),
	)
}

export async function packagedFile(lib: Library, file: SourceFile, path: string, source: string): Promise<string> {
	return withPack(lib, file, source, (read) =>
		inTempDir(lib, async (dir) => {
			const target = join(dir, safeName(path.split("/").pop()!))
			await extractAsset(read, path, target)
			return target
		}),
	)
}

const UNVIEWABLE = "表示に対応していない形式です。"

export async function modelFile(
	lib: Library,
	file: SourceFile,
	path: string,
	source: string | undefined,
): Promise<{ dir: string; target: string }> {
	if (![MODEL, MESH, CLIP].some((kind) => kind.test(path || file.name))) throw new UserError(UNVIEWABLE)
	if (source === undefined)
		return inTempDir(lib, async (dir) => {
			const blob = lib.store.blobPath(file.hash)
			const target = join(dir, "model")
			if (path) await extract(blob, path, target)
			else await link(blob, target).catch(() => copyFile(blob, target))
			return { dir, target }
		})
	return withPack(lib, file, source, (read) =>
		inTempDir(lib, async (dir) => {
			const target = join(dir, "model")
			await extractAsset(read, path, target)
			return { dir, target }
		}),
	)
}

const looks = new Map<string, { dir: string; textures: string[] }>()
const KEPT_LOOKS = 4

export async function keepLook(dir: string, textures: string[]): Promise<string> {
	const id = randomUUID()
	looks.set(id, { dir, textures })
	for (const [old, look] of looks) {
		if (looks.size <= KEPT_LOOKS) break
		looks.delete(old)
		await rm(look.dir, { recursive: true, force: true }).catch(() => {})
	}
	return id
}

export async function modelLook(
	lib: Library,
	file: SourceFile,
	path: string,
	source: string | undefined,
): Promise<ModelLook> {
	if (!MODEL.test(path || file.name)) throw new UserError(UNVIEWABLE)
	if (source === undefined) return { id: null, materials: [] }
	return withPack(lib, file, source, (read) =>
		inTempDir(lib, async (dir) => {
			const { materials, textures } = await readMaterials(packageParts(read), dir)
			return { id: await keepLook(dir, textures), materials }
		}),
	)
}

export async function prefabLook(
	lib: Library,
	file: SourceFile,
	path: string,
	source: string | undefined,
): Promise<PrefabLook> {
	if (!PREFAB.test(path) || source === undefined) throw new UserError(UNVIEWABLE)
	return withPack(lib, file, source, (read) =>
		inTempDir(lib, async (dir) => {
			const { look, textures } = await readPrefabLook(packageParts(read), path, dir)
			return { id: await keepLook(dir, textures), ...look }
		}),
	)
}

export async function controllerMotions(
	lib: Library,
	file: SourceFile,
	path: string,
	source: string | undefined,
): Promise<ControllerMotions> {
	if (!CONTROLLER.test(path) || source === undefined) throw new UserError(UNVIEWABLE)
	return withPack(lib, file, source, (read) => readControllerMotions(packageParts(read), path))
}

export function lookTexture(id: string, index: number): string {
	const file = looks.get(id)?.textures[index]
	if (!file) throw new UserError("ファイルが見つかりません。", 404)
	return file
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

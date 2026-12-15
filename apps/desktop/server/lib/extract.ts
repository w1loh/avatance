import { createWriteStream, existsSync } from "node:fs"
import { copyFile, mkdir, statfs } from "node:fs/promises"
import { basename, dirname, join } from "node:path"
import { pipeline } from "node:stream/promises"
import { ZipReader } from "./archive"
import { UserError } from "./errors"
import { windowsSafeName } from "./paths"
import { type FileStore, markDownloaded } from "./store"

const copies = new Map<string, Promise<string>>()

export const safeName = (path: string): string => windowsSafeName(basename(path))

export const extract = (blob: string, path: string, target: string): Promise<void> =>
	ZipReader.use(blob, async (zip) =>
		pipeline(await zip.stream(zip.find(path)), createWriteStream(target, { flags: "wx" })),
	)

async function ensureSpace(dir: string, size: number): Promise<void> {
	const info = await statfs(dir).catch(() => null)
	if (!info || info.bavail * info.bsize >= size + 64 * 1024 * 1024) return
	throw new UserError(
		`空き容量が不足しています。約 ${Math.ceil(size / 1024 ** 3)} GB の空き容量を確保してください。`,
		507,
	)
}

async function copyFileOut(store: FileStore, hash: string, path: string, name: string): Promise<string> {
	const target = join(await store.tempDir(), safeName(path || name))
	if (path) await extract(store.blobPath(hash), path, target)
	else await copyFile(store.blobPath(hash), target)
	await markDownloaded(target)
	return target
}

async function expand(store: FileStore, hash: string, path: string, name: string): Promise<string> {
	const prefix = path ? `${path}/` : ""
	const dir = await store.tempDir()
	const root = join(dir, safeName(path || name.replace(/\.zip$/i, "")))
	await ZipReader.use(store.blobPath(hash), async (zip) => {
		const entries = zip.contents.filter((e) => e.path.startsWith(prefix))
		if (!entries.length) throw new UserError("ZIP の中に見つかりません。", 404)
		await ensureSpace(
			dir,
			entries.reduce((n, e) => n + e.size, 0),
		)
		for (const entry of entries) {
			const target = join(root, entry.path.slice(prefix.length))
			await mkdir(dirname(target), { recursive: true })
			await pipeline(await zip.stream(entry), createWriteStream(target, { flags: "wx" }))
			await markDownloaded(target)
		}
	})
	return root
}

export async function copyOut(
	store: FileStore,
	{ hash, name }: { hash: string; name: string },
	path: string,
	whole: boolean,
): Promise<string> {
	const key = JSON.stringify([hash, path, whole])
	const known = await copies.get(key)?.catch(() => null)
	let copy = copies.get(key)
	if (!copy || !known || !existsSync(known))
		copies.set(key, (copy = (whole ? expand : copyFileOut)(store, hash, path, name)))
	return copy
}

export function decodeText(data: Buffer): string {
	if (data[0] === 0xff && data[1] === 0xfe) return new TextDecoder("utf-16le").decode(data)
	try {
		return new TextDecoder("utf-8", { fatal: true }).decode(data)
	} catch {
		return new TextDecoder("shift_jis").decode(data)
	}
}

import { createReadStream, createWriteStream, existsSync } from "node:fs"
import { readFile, rename, rm, stat } from "node:fs/promises"
import { Transform, type Readable } from "node:stream"
import { pipeline } from "node:stream/promises"
import { ZipFile } from "yazl"
import { safePath, ZipReader } from "./archive"
import { UserError } from "./errors"
import type { VpmManifest } from "./inspect"
import type { Library } from "./library"
import { ProgressLog } from "./progress"
import { checkScripts } from "./scripts"
import { hashFile, type FileStore } from "./store"
import { extractAssets, type UnityAsset } from "./unitypackage"

export interface BuildInput {
	hash: string
	name: string
	entries?: string[] | null
}

const FIXED_TIME = new Date(2000, 0, 1)
const STORED = /\.(png|jpe?g|mp3|ogg|mp4|webm|zip)$/i
const SHADER = /\.(shader|cginc|hlsl|glslinc|compute)$/i

export async function buildPackage(
	store: FileStore,
	releaseId: string,
	manifest: VpmManifest,
	inputs: BuildInput[],
	progress = new ProgressLog(),
	overlay = false,
): Promise<string> {
	const work = await store.tempDir()
	try {
		const byGuid = new Map<string, UnityAsset>()
		const byPath = new Map<string, string>()
		let serial = 0
		const merge = (assets: UnityAsset[]) => {
			for (const asset of assets) {
				const path = packagePath(asset.pathname)
				if (path === null) continue
				if (!asset.metaFile) throw new UserError(`.meta が欠けたファイルがあります（${path}）。`)
				const known = byGuid.get(asset.guid)
				if (known) {
					if (
						known.pathname === asset.pathname &&
						known.assetHash === asset.assetHash &&
						known.metaHash === asset.metaHash
					)
						continue
					if (overlay && known.pathname === asset.pathname && !known.assetFile === !asset.assetFile) {
						byGuid.set(asset.guid, asset)
						continue
					}
					throw new UserError(`同一 GUID で内容の異なるファイルがあります（${path}）。`)
				}
				const key = path.toLowerCase()
				if (byPath.has(key)) {
					const other = byGuid.get(byPath.get(key)!)!
					if (!asset.assetFile && !other.assetFile) continue
					throw new UserError(`同一の配置先を持つ別のファイルがあります（${path}）。`)
				}
				byGuid.set(asset.guid, asset)
				byPath.set(key, asset.guid)
			}
		}

		const sizes = new Map<string, number>()
		for (const { hash } of inputs) sizes.set(hash, (await stat(store.blobPath(hash))).size)
		progress.stage(
			"unitypackage を展開",
			0,
			30,
			[...sizes.values()].reduce((a, b) => a + b, 0),
		)
		const watch = (scale: number) => ({
			read: (size: number) => progress.advance(size * scale),
			found: (path: string) => progress.log(path),
		})
		for (const input of inputs) {
			const blob = store.blobPath(input.hash)
			progress.log(`# ${input.name}`)
			if (/\.unitypackage$/i.test(input.name)) {
				merge(await extractAssets(createReadStream(blob), work, String(serial++), watch(1)))
				continue
			}
			await ZipReader.use(blob, async (zip) => {
				const found = zip.contents.filter((e) => /\.unitypackage$/i.test(e.path))
				const chosen = input.entries ? found.filter((e) => input.entries!.includes(e.path)) : found
				if (!chosen.length || (input.entries && chosen.length !== input.entries.length)) {
					throw new UserError(
						`使用可能な unitypackage がありません（${input.name}）。「保管のみ」を選択してください。`,
					)
				}
				const scale =
					sizes.get(input.hash)! /
					Math.max(
						1,
						chosen.reduce((sum, e) => sum + e.size, 0),
					)
				for (const entry of chosen) {
					progress.log(`# ${entry.path}`)
					merge(await extractAssets(await zip.stream(entry), work, String(serial++), watch(scale)))
				}
			})
		}

		progress.stage("内容を検査", 30, 30, 1)
		await checkScripts(
			[...byGuid.values()].map((asset) => ({ path: packagePath(asset.pathname)!, file: asset.assetFile })),
		)
		for (const asset of byGuid.values()) {
			if (
				asset.assetFile &&
				SHADER.test(asset.pathname) &&
				(await stat(asset.assetFile)).size < 8 * 1024 * 1024 &&
				/["']Assets\//.test(await readFile(asset.assetFile, "latin1"))
			) {
				throw new UserError(
					`Assets フォルダへの配置が必須のシェーダーを含んでいます（${packagePath(asset.pathname)}）。`,
				)
			}
		}

		progress.stage(
			"Packages 導入用に圧縮",
			30,
			97,
			[...byGuid.values()].reduce((sum, asset) => sum + (asset.assetSize ?? 0), 0),
		)
		const out = `${store.builtPath(releaseId)}.part`
		const zip = new ZipFile()
		zip.on("error", (error: Error) => (zip.outputStream as Readable).destroy(error))
		const options = (path: string) => ({
			mtime: FIXED_TIME,
			mode: 0o100644,
			compressionLevel: STORED.test(path) ? 0 : 1,
		})
		zip.addBuffer(Buffer.from(`${JSON.stringify(manifest, null, 2)}\n`), "package.json", options("package.json"))
		for (const asset of [...byGuid.values()].sort((a, b) => (a.pathname < b.pathname ? -1 : 1))) {
			const path = packagePath(asset.pathname)!
			if (asset.assetFile) {
				zip.addReadStreamLazy(path, { ...options(path), size: asset.assetSize! }, (done) => {
					progress.log(path)
					const source = createReadStream(asset.assetFile!)
					const meter = new Transform({
						transform(chunk: Buffer, _encoding, next) {
							progress.advance(chunk.length)
							next(null, chunk)
						},
					})
					source.on("error", (error) => zip.emit("error", error))
					done(null, source.pipe(meter))
				})
			}
			zip.addFile(asset.metaFile!, `${path}.meta`, options(".meta"))
		}
		zip.end()
		try {
			await pipeline(zip.outputStream, createWriteStream(out))
			await rename(out, store.builtPath(releaseId))
		} finally {
			await rm(out, { force: true })
		}
		const built = store.builtPath(releaseId)
		progress.stage("照合値を計算", 97, 100, (await stat(built)).size)
		return await hashFile(built, (size) => progress.advance(size))
	} finally {
		await rm(work, { recursive: true, force: true })
	}
}

function packagePath(pathname: string): string | null {
	const path = safePath(pathname).replace(/\/$/, "")
	if (/^assets$/i.test(path)) return null
	const match = path.match(/^assets\/(.+)$/i)
	if (!match) throw new UserError(`Assets 以外に配置されるファイルを含んでいます（${path}）。`)
	if (/^package\.json(\.meta)?$/i.test(match[1]!))
		throw new UserError("package.json という名前のファイルは非対応です。")
	return match[1]!
}

export async function assemblePackage(
	lib: Library,
	id: string,
	manifest: VpmManifest,
	hashes: string[],
): Promise<string> {
	const files = hashes.map((hash) => lib.files.get(hash))
	const vpmFile = files.find((f) => f.inspection.vpm)
	if (vpmFile) {
		const vpm = vpmFile.inspection.vpm!
		if (files.length > 1) throw new UserError("VPM 形式の ZIP と、ほかのファイルの併用は不可能です。")
		if (vpm.name !== manifest.name || vpm.version !== manifest.version)
			throw new UserError(
				`ZIP の中の名前とバージョン（${vpm.name} ${vpm.version}）が配布インデックスと一致しません。`,
			)
		return lib.store.blobPath(vpmFile.hash)
	}
	if (!existsSync(lib.store.builtPath(id))) {
		const usable = files.filter((f) => f.inspection.unityPackages.length || f.inspection.error)
		if (!usable.length)
			throw new UserError("unitypackage を含まないため、Packages 導入は不可能です。", 422, { unbuildable: true })
		await buildPackage(lib.store, id, manifest, usable, undefined, true).catch((error) => {
			throw error instanceof UserError ? new UserError(error.message, 422, { unbuildable: true }) : error
		})
	}
	return lib.store.builtPath(id)
}

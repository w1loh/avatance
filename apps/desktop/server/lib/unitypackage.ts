import { createHash } from "node:crypto"
import { createReadStream, createWriteStream } from "node:fs"
import { open, stat } from "node:fs/promises"
import { join } from "node:path"
import { PassThrough, Transform, type Readable } from "node:stream"
import { pipeline } from "node:stream/promises"
import { createGunzip, createGzip } from "node:zlib"
import { extract, pack, type Header } from "tar-stream"
import type { LookMaterial } from "../../shared/types"
import { UserError } from "./errors"

const MAX_TOTAL = 32 * 1024 ** 3
const MAX_ENTRIES = 600_000
const MAX_META = 4 * 1024 * 1024
const MAX_META_FILE = 32 * 1024 * 1024
const MAX_PATHNAME = 4096
const MAX_PATHNAMES = 64 * 1024 * 1024
const MAX_PDFS = 32 * 1024 * 1024

const IMPORT_TOTAL = 4 * 1024 ** 3
const IMPORT_RATIO = 100
const RATIO_FLOOR = 64 * 1024 * 1024

interface Budget {
	bytes: number
	entries: number
	pathnames: number
	pdfs: number
	ratio: number
	read: number
	written: number
}
export const newBudget = (bytes = MAX_TOTAL, ratio = Number.POSITIVE_INFINITY): Budget => ({
	bytes,
	entries: MAX_ENTRIES,
	pathnames: MAX_PATHNAMES,
	pdfs: MAX_PDFS,
	ratio,
	read: 0,
	written: 0,
})
export const importBudget = (): Budget => newBudget(IMPORT_TOTAL, IMPORT_RATIO)
const exceeded = (budget: Budget) =>
	budget.bytes < 0 || (budget.written > RATIO_FLOOR && budget.written > budget.read * budget.ratio)
const tooLarge = () => new UserError("unitypackage の内容が大きすぎます。")

export interface UnityAsset {
	guid: string
	pathname: string
	assetFile?: string
	assetHash?: string
	assetSize?: number
	metaFile?: string
	metaHash?: string
}

type Part = "asset" | "asset.meta" | "pathname"

async function eachPart(
	source: Readable,
	handle: (guid: string, part: Part, body: Readable, size: number) => Promise<void>,
	onRead?: (size: number) => void,
	budget = newBudget(),
): Promise<void> {
	const tar = extract()
	const limit = new Transform({
		transform(chunk: Buffer, _encoding, next) {
			budget.bytes -= chunk.length
			budget.written += chunk.length
			if (exceeded(budget)) next(tooLarge())
			else next(null, chunk)
		},
	})
	const consume = (async () => {
		for await (const entry of tar) {
			const header = entry.header as Header
			if ((header.size ?? 0) > budget.bytes || --budget.entries < 0) throw tooLarge()
			const match = header.name.match(/^(?:\.\/)?([0-9a-f]{32})\/(asset|asset\.meta|pathname)$/i)
			if (match && (header.type === "file" || !header.type))
				await handle(
					match[1]!.toLowerCase(),
					match[2]!.toLowerCase() as Part,
					entry as unknown as Readable,
					header.size ?? 0,
				)
			entry.resume()
		}
	})()
	try {
		const meter = new PassThrough()
		meter.on("data", (chunk: Buffer) => {
			budget.read += chunk.length
			onRead?.(chunk.length)
		})
		await Promise.all([pipeline(source, meter, createGunzip(), limit, tar), consume])
	} catch (error) {
		if (error instanceof UserError) throw error
		if (exceeded(budget)) throw tooLarge()
		throw new UserError("unitypackage の読み取りに失敗しました。破損の可能性があります。")
	}
}

async function readText(body: Readable, limit = MAX_PATHNAME): Promise<string> {
	const chunks: Buffer[] = []
	let size = 0
	for await (const chunk of body) {
		size += (chunk as Buffer).length
		if (size > limit) throw new UserError("unitypackage の形式が不正です。")
		chunks.push(chunk as Buffer)
	}
	return Buffer.concat(chunks).toString("utf8")
}

const firstLine = (text: string) => text.split("\n")[0]!.trim()

const PDF = Buffer.from("%PDF")

async function readPdf(body: Readable): Promise<Buffer | null> {
	const chunks: Buffer[] = []
	let pdf: boolean | undefined
	for await (const chunk of body) {
		pdf ??= (chunk as Buffer).subarray(0, PDF.length).equals(PDF)
		if (pdf) chunks.push(chunk as Buffer)
	}
	return pdf ? Buffer.concat(chunks) : null
}

export async function scanPackage(
	source: Readable,
	budget = newBudget(),
	pdfSize = 0,
): Promise<{ pathnames: string[]; pdfs: { path: string; data: Buffer }[] }> {
	const paths = new Map<string, string>()
	const pdfs = new Map<string, Buffer>()
	await eachPart(
		source,
		async (guid, part, body, size) => {
			if (part === "pathname") {
				const path = firstLine(await readText(body))
				budget.pathnames -= path.length
				if (budget.pathnames < 0) throw tooLarge()
				paths.set(guid, path)
			} else if (part === "asset" && size && size <= pdfSize && size <= budget.pdfs) {
				const data = await readPdf(body)
				if (!data) return
				budget.pdfs -= size
				pdfs.set(guid, data)
			}
		},
		undefined,
		budget,
	)
	return {
		pathnames: [...paths.values()],
		pdfs: [...pdfs].flatMap(([guid, data]) => {
			const path = paths.get(guid)
			return path ? [{ path, data }] : []
		}),
	}
}

export const listPathnames = async (source: Readable, budget = newBudget()): Promise<string[]> =>
	(await scanPackage(source, budget)).pathnames

export async function listAssets(source: Readable): Promise<{ guid: string; path: string }[]> {
	const assets: { guid: string; path: string }[] = []
	const files = new Set<string>()
	await eachPart(source, async (guid, part, body) => {
		if (part === "pathname") assets.push({ guid, path: firstLine(await readText(body)) })
		else if (part === "asset") files.add(guid)
	})
	return assets.filter((a) => files.has(a.guid))
}

export type PackageSource = (use: (stream: Readable) => Promise<void>) => Promise<void>

export async function mergePackages(sources: PackageSource[], target: string): Promise<void> {
	const tar = pack()
	const written = pipeline(tar, createGzip({ level: 1 }), createWriteStream(target, { flags: "wx" }))
	const owner = new Map<string, number>()
	const fill = async () => {
		for (let i = sources.length - 1; i >= 0; i--) {
			await sources[i]!((stream) =>
				eachPart(stream, async (guid, part, body, size) => {
					if ((owner.get(guid) ?? i) !== i) return
					owner.set(guid, i)
					await pipeline(body, tar.entry({ name: `${guid}/${part}`, size }))
				}),
			)
		}
		tar.finalize()
	}
	await Promise.all([
		written,
		fill().catch((error) => {
			tar.destroy(error)
			throw error
		}),
	])
}

export async function indexAssets(
	source: Readable,
	onRead?: (size: number) => void,
): Promise<{ guid: string; path: string; size: number; sha256: string }[]> {
	const assets = new Map<string, { path?: string; size?: number; sha256?: string }>()
	await eachPart(
		source,
		async (guid, part, body) => {
			if (part === "asset.meta") return
			const asset = assets.get(guid) ?? {}
			assets.set(guid, asset)
			if (part === "pathname") {
				asset.path = firstLine(await readText(body))
				return
			}
			const digest = createHash("sha256")
			let size = 0
			for await (const chunk of body) {
				digest.update(chunk as Buffer)
				size += (chunk as Buffer).length
			}
			Object.assign(asset, { size, sha256: digest.digest("hex") })
		},
		onRead,
	)
	return [...assets].flatMap(([guid, { path, size, sha256 }]) =>
		path && sha256 ? [{ guid, path, size: size!, sha256 }] : [],
	)
}

async function writeBody(body: Readable, path: string, limit = Infinity): Promise<{ hash: string; size: number }> {
	const digest = createHash("sha256")
	let size = 0
	const failed = () => {
		throw new UserError("作業ファイルの書き込みに失敗しました。保存先の空き容量を確認してください。", 507)
	}
	const file = await open(path, "w").catch(failed)
	try {
		for await (const chunk of body) {
			digest.update(chunk as Buffer)
			size += (chunk as Buffer).length
			if (size > limit) throw tooLarge()
			await file.writeFile(chunk as Buffer).catch(failed)
		}
	} finally {
		await file.close()
	}
	return { hash: digest.digest("hex"), size }
}

export async function extractAssets(
	source: Readable,
	dir: string,
	prefix: string,
	watch?: { read: (size: number) => void; found: (pathname: string) => void },
): Promise<UnityAsset[]> {
	const assets = new Map<string, UnityAsset>()
	await eachPart(
		source,
		async (guid, part, body) => {
			const asset = assets.get(guid) ?? { guid, pathname: "" }
			assets.set(guid, asset)
			if (part === "pathname") {
				asset.pathname = firstLine(await readText(body))
				watch?.found(asset.pathname)
				return
			}
			const file = join(dir, `${prefix}-${guid}-${part === "asset" ? "a" : "m"}`)
			const { hash, size } = await writeBody(body, file, part === "asset" ? undefined : MAX_META_FILE)
			if (part === "asset") Object.assign(asset, { assetFile: file, assetHash: hash, assetSize: size })
			else Object.assign(asset, { metaFile: file, metaHash: hash })
		},
		watch?.read,
	)
	return [...assets.values()].filter((asset) => asset.pathname)
}

export async function extractAsset(
	read: () => Promise<Readable>,
	pathname: string,
	target: string,
): Promise<{ guid: string; meta: string | null }> {
	let guid = ""
	await eachPart(await read(), async (id, part, body) => {
		if (part === "pathname" && firstLine(await readText(body)) === pathname) guid = id
	})
	if (!guid) throw new UserError("unitypackage の中に見つかりません。", 404)
	let found = false
	let meta: string | null = null
	await eachPart(await read(), async (id, part, body) => {
		if (id !== guid) return
		if (part === "asset") {
			await writeBody(body, target)
			found = true
		}
		if (part === "asset.meta") meta = await readText(body, MAX_META)
	})
	if (!found) throw new UserError("unitypackage の中に見つかりません。", 404)
	return { guid, meta }
}

export const SCRIPT = /\.(cs|dll|asmdef|asmref|rsp|so|dylib)$/i
export const metaGuid = (meta: string | null) => meta?.match(/^guid:\s*([0-9a-f]{32})\s*$/im)?.[1]?.toLowerCase()

export interface PackEntry {
	guid: string
	pathname: string
	meta: string | null
	source: string | Buffer
}

export async function packAssets(entries: PackEntry[], target: string): Promise<void> {
	const tar = pack()
	const written = pipeline(tar, createGzip({ level: 1 }), createWriteStream(target, { flags: "wx" }))
	const fill = async () => {
		for (const { guid, pathname, meta, source } of entries) {
			if (typeof source === "string") {
				const { size } = await stat(source)
				await pipeline(createReadStream(source), tar.entry({ name: `${guid}/asset`, size }))
			} else tar.entry({ name: `${guid}/asset` }, source)
			tar.entry({ name: `${guid}/asset.meta` }, meta ?? `fileFormatVersion: 2\nguid: ${guid}\n`)
			tar.entry({ name: `${guid}/pathname` }, pathname)
		}
		tar.finalize()
	}
	await Promise.all([
		written,
		fill().catch((error) => {
			tar.destroy(error)
			throw error
		}),
	])
}

export const packAsset = (source: string, target: string, pathname: string, guid: string, meta: string | null) =>
	packAssets([{ guid, pathname, meta, source }], target)

const MATERIAL_SIZE = 1024 * 1024
const MATERIAL_TOTAL = 64 * 1024 * 1024
const TEXTURE = /\.(png|jpe?g)$/i
const MAX_TEXTURES = 64
const MAX_TEXTURE = 64 * 1024 * 1024
const TEXTURE_TOTAL = 512 * 1024 * 1024

export function parseMaterial(name: string, text: string): Omit<LookMaterial, "texture"> & { guid?: string } {
	const number = (key: string, fallback: number) => {
		const value = Number(text.match(new RegExp(`^\\s*- ${key}: (-?[\\d.]+(?:e-?\\d+)?)\\s*$`, "m"))?.[1])
		return Number.isFinite(value) ? value : fallback
	}
	const rgba = text.match(/^\s*- _Color: \{r: (-?[\d.e-]+), g: (-?[\d.e-]+), b: (-?[\d.e-]+), a: (-?[\d.e-]+)\}/m)
	const color = (rgba ? rgba.slice(1).map(Number) : [1, 1, 1, 1]).map((v) =>
		Number.isFinite(v) ? Math.min(Math.max(v, 0), 1) : 1,
	) as LookMaterial["color"]
	const cutoff = number("_Cutoff", 0.5)
	const queue = Number(text.match(/^\s*m_CustomRenderQueue: (-?\d+)/m)?.[1] ?? -1)
	return {
		name,
		color,
		cutoff,
		alpha: cutoff !== 0.5 || queue >= 2450,
		guid: text.match(/- _MainTex:\s+m_Texture: \{fileID: \d+, guid: ([0-9a-f]{32})/)?.[1],
	}
}

export async function readMaterials(
	read: () => Promise<Readable>,
	dir: string,
): Promise<{ materials: LookMaterial[]; textures: string[] }> {
	const pathnames = new Map<string, string>()
	const bodies = new Map<string, string>()
	let kept = 0
	await eachPart(await read(), async (guid, part, body, size) => {
		if (part === "pathname") pathnames.set(guid, firstLine(await readText(body)))
		else if (part === "asset" && size <= MATERIAL_SIZE && kept + size <= MATERIAL_TOTAL) {
			kept += size
			bodies.set(guid, await readText(body, MATERIAL_SIZE))
		}
	})
	const found = [...bodies]
		.filter(([guid]) => /\.mat$/i.test(pathnames.get(guid) ?? ""))
		.map(([guid, text]) =>
			parseMaterial(
				pathnames
					.get(guid)!
					.replace(/^.*\//, "")
					.replace(/\.mat$/i, ""),
				text,
			),
		)
	const wanted = new Map<string, number>()
	for (const { guid } of found)
		if (guid && TEXTURE.test(pathnames.get(guid) ?? "") && !wanted.has(guid) && wanted.size < MAX_TEXTURES)
			wanted.set(guid, wanted.size)
	const textures: string[] = []
	let written = 0
	if (wanted.size)
		await eachPart(await read(), async (guid, part, body, size) => {
			const index = wanted.get(guid)
			if (part !== "asset" || index === undefined || written + size > TEXTURE_TOTAL) return
			written += size
			const ext = pathnames.get(guid)!.match(TEXTURE)![1]!.toLowerCase()
			const file = join(dir, `t${index}.${ext}`)
			await writeBody(body, file, MAX_TEXTURE)
			textures[index] = file
		})
	return {
		materials: found.map(({ guid, ...rest }) => {
			const index = guid === undefined ? undefined : wanted.get(guid)
			return { ...rest, texture: index !== undefined && textures[index] ? index : null }
		}),
		textures,
	}
}

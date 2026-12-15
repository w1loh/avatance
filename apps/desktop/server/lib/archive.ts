import type { Readable } from "node:stream"
import { fromBuffer, open, type Entry, type ZipFile } from "yauzl"
import { UserError } from "./errors"

const MAX_ENTRIES = 200_000
const MAX_TOTAL = 32 * 1024 ** 3

export interface ZipEntry {
	path: string
	size: number
	raw: Entry
}

export function decodeName(raw: Buffer, isUtf8: boolean): string {
	if (!isUtf8) {
		try {
			return new TextDecoder("utf-8", { fatal: true }).decode(raw)
		} catch {}
		return new TextDecoder("shift_jis").decode(raw)
	}
	return new TextDecoder("utf-8").decode(raw)
}

export function safePath(name: string): string {
	const path = name.replaceAll("\\", "/")
	const parts = path.split("/")
	const bad =
		path.startsWith("/") ||
		/^[a-z]:/i.test(path) ||
		parts.some(
			(part, i) =>
				part === ".." ||
				part === "." ||
				(part === "" && i !== parts.length - 1) ||
				/[\x00-\x1f<>:"|?*]/.test(part) ||
				/[. ]$/.test(part) ||
				/^(con|prn|aux|nul|com\d|lpt\d)(\.|$)/i.test(part),
		)
	if (bad || !path) throw new UserError("安全に展開不可能な名前のファイルを含んでいます。")
	return path
}

export class ZipReader {
	private constructor(
		private readonly zip: ZipFile,
		readonly entries: ZipEntry[],
	) {}

	private static async open(source: string | Buffer): Promise<ZipReader> {
		const zip = await new Promise<ZipFile>((resolve, reject) => {
			const options = { lazyEntries: true, autoClose: false, decodeStrings: false, validateEntrySizes: true }
			const done = (error: Error | null, file?: ZipFile) =>
				error || !file
					? reject(new UserError("ZIP としての読み取りに失敗しました。破損の可能性があります。"))
					: resolve(file)
			if (typeof source === "string") open(source, options, done)
			else fromBuffer(source, options, done)
		})
		try {
			const entries = await new Promise<ZipEntry[]>((resolve, reject) => {
				const found: ZipEntry[] = []
				let total = 0
				zip.on("error", () => reject(new UserError("ZIP の一覧の読み取りに失敗しました。")))
				zip.on("end", () => resolve(found))
				zip.on("entry", (entry: Entry) => {
					try {
						const path = safePath(
							decodeName(
								entry.fileName as unknown as Buffer,
								(entry.generalPurposeBitFlag & 0x800) !== 0,
							),
						)
						if (((entry.externalFileAttributes >>> 16) & 0xf000) === 0xa000)
							throw new UserError("シンボリックリンクを含む ZIP は非対応です。")
						total += entry.uncompressedSize
						if (total > MAX_TOTAL || found.length >= MAX_ENTRIES)
							throw new UserError("ZIP の内容が大きすぎます。")
						if (!path.endsWith("/")) found.push({ path, size: entry.uncompressedSize, raw: entry })
						zip.readEntry()
					} catch (error) {
						reject(error)
					}
				})
				zip.readEntry()
			})
			return new ZipReader(zip, entries)
		} catch (error) {
			zip.close()
			throw error
		}
	}

	static async use<T>(source: string | Buffer, run: (zip: ZipReader) => Promise<T>): Promise<T> {
		const zip = await ZipReader.open(source)
		try {
			return await run(zip)
		} finally {
			zip.zip.close()
		}
	}

	get contents(): ZipEntry[] {
		return this.entries.filter((e) => !e.path.startsWith("__MACOSX/"))
	}

	find(path: string): ZipEntry {
		const entry = this.entries.find((e) => e.path === path)
		if (!entry) throw new UserError("ZIP の中に見つかりません。", 404)
		return entry
	}

	stream(entry: ZipEntry): Promise<Readable> {
		return new Promise((resolve, reject) => {
			this.zip.openReadStream(entry.raw, (error, stream) =>
				error || !stream
					? reject(new UserError("ZIP の内容の読み取りに失敗しました。パスワード付きの可能性があります。"))
					: resolve(stream),
			)
		})
	}

	async read(entry: ZipEntry, limit: number): Promise<Buffer> {
		if (entry.size > limit) throw new UserError("ファイルが大きすぎます。")
		const chunks: Buffer[] = []
		for await (const chunk of await this.stream(entry)) chunks.push(chunk as Buffer)
		return Buffer.concat(chunks)
	}
}

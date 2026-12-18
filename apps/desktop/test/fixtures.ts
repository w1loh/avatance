import { createHash } from "node:crypto"
import { mkdtempSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { DatabaseSync } from "node:sqlite"
import { Readable } from "node:stream"
import { buffer } from "node:stream/consumers"
import { gzipSync } from "node:zlib"
import { pack } from "tar-stream"
import { ZipFile } from "yazl"
import { upgradeLegacy } from "../server/lib/legacy"

export const tempDir = () => mkdtempSync(join(tmpdir(), "avatance-test-"))
export const guidOf = (text: string) => createHash("md5").update(text).digest("hex")
export const stream = (data: Buffer) => Readable.from([data])

export async function unityPackage(
	files: Record<string, string | null>,
	guids: Record<string, string> = {},
): Promise<Buffer> {
	const tar = pack()
	for (const [path, body] of Object.entries(files)) {
		const guid = guids[path] ?? guidOf(path)
		if (body !== null) tar.entry({ name: `${guid}/asset` }, body)
		tar.entry({ name: `${guid}/asset.meta` }, `fileFormatVersion: 2\nguid: ${guid}\n`)
		tar.entry({ name: `${guid}/pathname` }, `${path}\n00`)
	}
	tar.finalize()
	return gzipSync(await buffer(tar))
}

export async function zip(files: Record<string, string | Buffer>): Promise<Buffer> {
	const out = new ZipFile()
	for (const [name, body] of Object.entries(files)) out.addBuffer(Buffer.from(body), name)
	out.end()
	return buffer(out.outputStream as Readable)
}

export async function zipWithRawName(raw: Buffer, body: string): Promise<Buffer> {
	const placeholder = "x".repeat(raw.length)
	const data = await zip({ [placeholder]: body })
	for (let at = data.indexOf(placeholder); at >= 0; at = data.indexOf(placeholder, at + 1)) raw.copy(data, at)
	for (const [signature, offset] of [
		["504b0304", 6],
		["504b0102", 8],
	] as const) {
		const at = data.indexOf(Buffer.from(signature, "hex")) + offset
		data.writeUInt16LE(data.readUInt16LE(at) & ~0x800, at)
	}
	return data
}

export function webp(body: string, size = 500): Buffer {
	const data = Buffer.alloc(40)
	data.write("RIFF", 0, "latin1")
	data.write("WEBPVP8L", 8, "latin1")
	data[20] = 0x2f
	data.writeUInt32LE((size - 1) | ((size - 1) << 14), 21)
	return Buffer.concat([data, Buffer.from(body)])
}
export const dataUrl = (data: Buffer): string => `data:image/webp;base64,${data.toString("base64")}`

export function legacyDatabase(path: string, version: number): DatabaseSync {
	const db = new DatabaseSync(path)
	db.exec("PRAGMA foreign_keys = ON; PRAGMA journal_mode = MEMORY; PRAGMA synchronous = OFF")
	upgradeLegacy(db, 0, version)
	db.exec("PRAGMA journal_mode = DELETE; PRAGMA synchronous = FULL")
	return db
}

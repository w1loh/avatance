import { createHash } from "node:crypto"
import { mkdtempSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { DatabaseSync } from "node:sqlite"
import { Readable } from "node:stream"
import { buffer } from "node:stream/consumers"
import { deflateSync, gzipSync } from "node:zlib"
import { VN3_LETTERS } from "@avatance/shared"
import { pack } from "tar-stream"
import { ZipFile } from "yazl"
import { upgradeLegacy } from "../server/lib/legacy"

export const tempDir = () => mkdtempSync(join(tmpdir(), "avatance-test-"))
export const guidOf = (text: string) => createHash("md5").update(text).digest("hex")
export const stream = (data: Buffer) => Readable.from([data])

export async function unityPackage(
	files: Record<string, string | Buffer | null>,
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

export function textPdf(lines: { text: string; colored?: boolean }[]): Buffer {
	const hex = (text: string) => Buffer.from(text, "utf16le").swap16().toString("hex")
	const content = lines
		.map(
			({ text, colored }, i) =>
				`${colored ? "0 0 1" : "0 0 0"} rg BT /F1 10 Tf 1 0 0 1 40 ${800 - i * 12} Tm <${hex(text)}> Tj ET`,
		)
		.join("\n")
	const cmap = "begincmap\n1 beginbfrange\n<0000> <FFFF> <0000>\nendbfrange\nendcmap"
	const stream = (id: number, data: Buffer, extra = "") =>
		Buffer.concat([
			Buffer.from(`${id} 0 obj\n<</Length ${data.length}${extra}>>\nstream\n`),
			data,
			Buffer.from("\nendstream\nendobj\n"),
		])
	return Buffer.concat([
		Buffer.from("%PDF-1.4\n1 0 obj\n<</Type /Catalog /Pages 2 0 R>>\nendobj\n"),
		Buffer.from("2 0 obj\n<</Type /Pages /Kids [3 0 R] /Count 1>>\nendobj\n"),
		Buffer.from(
			"3 0 obj\n<</Type /Page /Parent 2 0 R /Resources <</Font <</F1 4 0 R>>>> /Contents 6 0 R>>\nendobj\n",
		),
		Buffer.from("4 0 obj\n<</Type /Font /Subtype /Type0 /Encoding /Identity-H /ToUnicode 5 0 R>>\nendobj\n"),
		stream(5, Buffer.from(cmap)),
		stream(6, deflateSync(Buffer.from(content)), " /Filter /FlateDecode"),
		Buffer.from("%%EOF\n"),
	])
}

export const LICENSE_VALUES: Record<string, string> = {
	A: "営利・非営利の目的問わず利用を許可します",
	B: "非営利の目的に限り利用を許可します",
	E: "許可しません",
	F: "許可します（ただし棲み分けはおこなうこと）",
	R: "権利者に個別に問い合わせて下さい",
	S: "営利・非営利の目的問わず配布等（頒布、送信を含む）を許可します",
	V: "不要ですがあると嬉しいです",
}

export const vn3Pdf = (special = "なし") =>
	textPdf([
		{ text: "架空の衣装利用規約" },
		{ text: "個別条件" },
		...VN3_LETTERS.flatMap((letter) => [
			{ text: `${letter}. 架空の項目の説明` },
			{ text: "（続き）" },
			{ text: LICENSE_VALUES[letter] ?? "許可します", colored: true },
		]),
		{ text: "3. 特記事項" },
		{ text: "X. 特記事項" },
		{ text: special, colored: true },
		{ text: "8. 利用規約のバージョン" },
		{ text: "1.02", colored: true },
		{
			text: "この利用規約は、VN3ライセンスVer.1.10に準拠したVN3ライセンス利用規約ジェネレータVer.1.11を利用して、",
		},
		{ text: "架空のショップ", colored: true },
		{ text: "によって作成されました。" },
	])

const CUBE = [-1, -1, -1, 1, -1, -1, 1, 1, -1, -1, 1, -1, -1, -1, 1, 1, -1, 1, 1, 1, 1, -1, 1, 1]
const FACES = [0, 1, 2, -4, 4, 7, 6, -6, 0, 4, 5, -2, 1, 5, 6, -3, 2, 6, 7, -4, 3, 7, 4, -1]

const UV = [0, 0, 1, 0, 1, 1, 0, 1]
const UV_INDEX = [0, 1, 2, 3, 0, 1, 2, 3, 0, 1, 2, 3, 0, 1, 2, 3, 0, 1, 2, 3, 0, 1, 2, 3]

const geometry = (id: number) => `	Geometry: ${id}, "Geometry::Mesh", "Mesh" {
		Vertices: *${CUBE.length} {
			a: ${CUBE.join(",")}
		}
		PolygonVertexIndex: *${FACES.length} {
			a: ${FACES.join(",")}
		}
		LayerElementUV: 0 {
			MappingInformationType: "ByPolygonVertex"
			ReferenceInformationType: "IndexToDirect"
			UV: *${UV.length} {
				a: ${UV.join(",")}
			}
			UVIndex: *${UV_INDEX.length} {
				a: ${UV_INDEX.join(",")}
			}
		}
		LayerElementMaterial: 0 {
			MappingInformationType: "ByPolygon"
			Materials: *6 {
				a: 0,0,0,0,1,1
			}
		}
	}`

export function fbx({ up = 1, move = [0, 0, 0], nodes = ["Cube"] } = {}) {
	return Buffer.from(`; FBX 7.4.0 project file
GlobalSettings:  {
	Properties70:  {
		P: "UpAxis", "int", "Integer", "",${up}
	}
}
Objects:  {
${nodes.map((_, i) => geometry(i ? 100 + i : 10)).join("\n")}
	Material: 30, "Material::mt_body", "" {
	}
	Material: 31, "Material::髪.001", "" {
	}
${nodes
	.map(
		(name, i) => `	Model: ${20 + i}, "Model::${name}", "Mesh" {
		Properties70:  {
			P: "Lcl Translation", "Lcl Translation", "", "A",${move[0]! + i * 3},${move[1]},${move[2]}
		}
	}`,
	)
	.join("\n")}
}
Connections:  {
${nodes
	.map(
		(_, i) => `	C: "OO",${i ? 100 + i : 10},${20 + i}
	C: "OO",${20 + i},0
	C: "OO",30,${20 + i}
	C: "OO",31,${20 + i}`,
	)
	.join("\n")}
}
`)
}

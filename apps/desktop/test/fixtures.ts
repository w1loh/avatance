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

const FIGURE: [name: string, parent: number, at: number[], to: number[], thick: number][] = [
	["Hips", -1, [0, 90, 0], [0, 100, 0], 12],
	["Spine", 0, [0, 100, 0], [0, 115, 0], 10],
	["Chest", 1, [0, 115, 0], [0, 134, 0], 13],
	["Neck", 2, [0, 135, 0], [0, 142, 0], 4],
	["Head", 3, [0, 142, 0], [0, 164, 0], 10],
	...["L", "R"].flatMap((side, i): typeof FIGURE => {
		const x = i ? -1 : 1
		const first = 5 + i * 6
		return [
			[`Upper Arm.${side}`, 2, [15 * x, 131, 0], [39 * x, 131, 0], 4],
			[`Lower Arm.${side}`, first, [40 * x, 131, 0], [61 * x, 131, 0], 3.5],
			[`Hand.${side}`, first + 1, [62 * x, 131, 0], [75 * x, 131, 0], 3],
			[`Upper Leg.${side}`, 0, [8 * x, 88, 0], [8 * x, 49, 0], 6],
			[`Lower Leg.${side}`, first + 3, [8 * x, 48, 0], [8 * x, 9, 0], 5],
			[`Foot.${side}`, first + 4, [8 * x, 7, 0], [8 * x, 3, 12], 3.5],
		]
	}),
]

export function figure({ parts = /./, grow = 0 } = {}): Buffer {
	const array = (name: string, list: number[]) => `${name}: *${list.length} {\n a: ${list.join(",")}\n}`
	const boxes = FIGURE.map(([, , at, to, base]) => [at, to, base + grow] as const).map(([at, to, thick]) =>
		[0, 1, 2, 3, 4, 5, 6, 7].flatMap((corner) =>
			[0, 1, 2].map((axis) => {
				const high = CUBE[corner * 3 + axis]! > 0
				const [low, top] = [Math.min(at[axis]!, to[axis]!), Math.max(at[axis]!, to[axis]!)]
				return (
					(high ? top : low) +
					(top - low > thick ? 0 : high ? thick : -thick) * (axis === 1 && at[1]! < 8 ? 0.8 : 1)
				)
			}),
		),
	)
	const faces = FIGURE.flatMap(([name], box) =>
		(parts.test(name) ? FACES : []).map((f) => (f < 0 ? f - box * 8 : f + box * 8)),
	)
	const head = Array.from({ length: 8 }, (_, i) => 4 * 8 + i)
	const bones = FIGURE.map(([name, parent, at], i) => {
		const from = parent < 0 ? [0, 0, 0] : FIGURE[parent]![2]
		const move = at.map((v, axis) => v - from[axis]!)
		return `Model: ${200 + i}, "Model::${name}", "LimbNode" {\nProperties70: {\nP: "Lcl Translation", "Lcl Translation", "", "A",${move.join(",")}\n}\n}
Deformer: ${300 + i}, "SubDeformer::", "Cluster" {\n${array(
			"Indexes",
			Array.from({ length: 8 }, (_, k) => i * 8 + k),
		)}\n${array("Weights", Array(8).fill(1))}\n}`
	})
	return Buffer.from(`; FBX 7.4.0 project file
Objects:  {
Geometry: 10, "Geometry::Body", "Mesh" {
${array("Vertices", boxes.flat())}
${array("PolygonVertexIndex", faces)}
}
Geometry: 11, "Geometry::smile", "Shape" {
${array("Indexes", head)}
${array(
	"Vertices",
	head.flatMap(() => [0, 10, 0]),
)}
}
Material: 30, "Material::mt_body", "" {
}
Model: 20, "Model::Body", "Mesh" {
}
Model: 100, "Model::Armature", "Null" {
}
Deformer: 40, "Deformer::", "Skin" {
}
Deformer: 41, "Deformer::", "BlendShape" {
}
Deformer: 42, "SubDeformer::smile", "BlendShapeChannel" {
}
${bones.join("\n")}
}
Connections:  {
C: "OO",10,20
C: "OO",20,0
C: "OO",100,0
C: "OO",30,20
C: "OO",40,10
C: "OO",41,10
C: "OO",42,41
C: "OO",11,42
${FIGURE.map(
	([, parent], i) => `C: "OO",${200 + i},${parent < 0 ? 100 : 200 + parent}
C: "OO",${300 + i},40
C: "OO",${200 + i},${300 + i}`,
).join("\n")}
}
`)
}

export function omochi({ names = ["Hat"], version = 1, parents = [null, 0] as (number | null)[] } = {}): Buffer {
	const views: object[] = []
	const chunks: Buffer[] = []
	let offset = 0
	const view = (type: "float32" | "uint32", width: number, values: number[]) => {
		const body = Buffer.from((type === "float32" ? new Float32Array(values) : new Uint32Array(values)).buffer)
		views.push({
			byte_offset: offset,
			byte_length: body.length,
			component_type: type,
			component_count: width,
			count: values.length / width,
		})
		chunks.push(body)
		offset += body.length
		return views.length - 1
	}
	const world = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]
	const corners = [0, 0, 1, 1, 0, 1, 1, 0, 2, 0, 0, 2]
	const meshes = names.map((name) => ({
		name,
		positions: view("float32", 3, corners),
		loop_vertex_indices: view("uint32", 1, [0, 1, 2, 3, 0, 2, 3]),
		polygon_loop_counts: view("uint32", 1, [4, 3]),
		polygon_material_indices: view("uint32", 1, [0, 1]),
		uv_layers: [{ name: "UV", data: view("float32", 2, [0, 0, 1, 0, 1, 1, 0, 1, 0, 0, 1, 1, 0, 1]) }],
		materials: [{ name: "布" }, { name: "金具" }],
		vertex_groups: [
			{
				name: "Head_MFBase",
				vertex_indices: view("uint32", 1, [0, 1, 2]),
				weights: view("float32", 1, [1, 1, 0.5]),
			},
			{ name: "Unknown", vertex_indices: view("uint32", 1, [3]), weights: view("float32", 1, [1]) },
		],
		shape_keys: [
			{ name: "Basis", relative_key_index: null, positions: view("float32", 3, corners) },
			{
				name: "大きく",
				relative_key_index: 0,
				positions: view("float32", 3, [...corners.slice(0, 9), 0, 0, 3]),
			},
		],
	}))
	const json = Buffer.from(
		JSON.stringify({
			version,
			coordinate_system: "blender_z_up",
			buffer_views: views,
			objects: [
				{ name: "Armature", type: "ARMATURE", world_matrix: world, mesh_index: null, armature_index: 0 },
				...names.map((name, i) => ({
					name,
					type: "MESH",
					world_matrix: world,
					mesh_index: i,
					armature_index: null,
				})),
			],
			meshes,
			armatures: [
				{
					bones: [
						{
							name: "Hips_MFBase",
							parent_index: parents[0],
							matrix_local: [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 1, 0, 0, 0, 1],
						},
						{
							name: "Head_MFBase",
							parent_index: parents[1],
							matrix_local: [1, 0, 0, 0, 0, 1, 0, 1, 0, 0, 1, 2, 0, 0, 0, 1],
						},
					],
				},
			],
		}),
	)
	const header = Buffer.alloc(16)
	header.write("ORS\0", "latin1")
	header.writeUInt32LE(version, 4)
	header.writeUInt32LE(json.length, 8)
	header.writeUInt32LE(offset, 12)
	return Buffer.concat([header, json, Buffer.alloc((4 - (json.length % 4)) % 4), ...chunks])
}

export function unityMesh({ id = 4300000, compressed = 0 } = {}): string {
	const points = [0, 0, 0, 1, 0, 0, 1, 1, 0, 0, 1, 0]
	const vertices = Buffer.alloc(4 * 20 + 4 * 32)
	for (let i = 0; i < 4; i++) {
		for (let k = 0; k < 3; k++) vertices.writeFloatLE(points[i * 3 + k]!, i * 20 + k * 4)
		vertices.writeFloatLE(i / 4, i * 20 + 12)
		vertices.writeFloatLE(0.5, i * 20 + 16)
		vertices.writeFloatLE(1, 80 + i * 32)
		vertices.writeUInt32LE(i < 2 ? 0 : 1, 80 + i * 32 + 16)
	}
	const indices = Buffer.from(new Uint16Array([0, 1, 2, 0, 2, 3]).buffer).toString("hex")
	const channel = (stream: number, offset: number, format: number, dimension: number) =>
		`    - stream: ${stream}\n      offset: ${offset}\n      format: ${format}\n      dimension: ${dimension}\n`
	const empty = channel(0, 0, 0, 0)
	const submesh = (first: number) =>
		`  - serializedVersion: 2\n    firstByte: ${first}\n    indexCount: 3\n    topology: 0\n    baseVertex: 0\n`
	const bind = (height: number) =>
		["100 0 0 0", `0 100 0 ${-height}`, "0 0 100 0", "0 0 0 1"]
			.flatMap((row, r) => row.split(" ").map((v, c) => `e${r}${c}: ${r < 3 && c < 3 ? Number(v) / 100 : v}`))
			.join("\n    ")
	return `%YAML 1.1
%TAG !u! tag:unity3d.com,2011:
--- !u!43 &${id}
Mesh:
  m_Name: 頭
  m_SubMeshes:
${submesh(0)}${submesh(6)}  m_Shapes:
    vertices:
    - vertex: {x: 0.5, y: 0, z: 0}
      normal: {x: 0, y: 0, z: 0}
      tangent: {x: 0, y: 0, z: 0}
      index: 2
    shapes:
    - firstVertex: 0
      vertexCount: 1
      hasNormals: 0
      hasTangents: 0
    channels:
    - name: "\\u7B11\\u9854"
      nameHash: 1
      frameIndex: 0
      frameCount: 1
    fullWeights:
    - 100
  m_BindPose:
  - ${bind(0)}
  - ${bind(1)}
  m_BoneNameHashes: 
  m_MeshCompression: ${compressed}
  m_IndexFormat: 0
  m_IndexBuffer: ${indices}
  m_VertexData:
    serializedVersion: 3
    m_VertexCount: 4
    m_Channels:
${channel(0, 0, 0, 3)}${empty.repeat(3)}${channel(0, 12, 0, 2)}${empty.repeat(7)}${channel(1, 0, 0, 4)}${channel(1, 16, 10, 4)}    m_DataSize: ${vertices.length}
    _typelessdata: ${vertices.toString("hex")}
  m_StreamData:
    serializedVersion: 2
    offset: 0
    size: 0
    path: 
`
}

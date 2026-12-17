import { readFileSync, rmSync } from "node:fs"
import { afterEach, beforeEach, expect, it } from "vitest"
import { readModel } from "../app/utils/fbx"
import { matchLooks } from "../app/utils/looks"
import { Library } from "../server/lib/library"
import { lookTexture, modelFile, modelLook } from "../server/lib/unity-assets"
import { parseMaterial } from "../server/lib/unitypackage"
import { guidOf, stream, tempDir, unityPackage, zip } from "./fixtures"

const CUBE = [-1, -1, -1, 1, -1, -1, 1, 1, -1, -1, 1, -1, -1, -1, 1, 1, -1, 1, 1, 1, 1, -1, 1, 1]
const FACES = [0, 1, 2, -4, 4, 7, 6, -6, 0, 4, 5, -2, 1, 5, 6, -3, 2, 6, 7, -4, 3, 7, 4, -1]

const UV = [0, 0, 1, 0, 1, 1, 0, 1]
const UV_INDEX = [0, 1, 2, 3, 0, 1, 2, 3, 0, 1, 2, 3, 0, 1, 2, 3, 0, 1, 2, 3, 0, 1, 2, 3]

function fbx({ up = 1, move = [0, 0, 0] } = {}) {
	return Buffer.from(`; FBX 7.4.0 project file
GlobalSettings:  {
	Properties70:  {
		P: "UpAxis", "int", "Integer", "",${up}
	}
}
Objects:  {
	Geometry: 10, "Geometry::Cube", "Mesh" {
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
	}
	Material: 30, "Material::mt_body", "" {
	}
	Material: 31, "Material::髪.001", "" {
	}
	Model: 20, "Model::Cube", "Mesh" {
		Properties70:  {
			P: "Lcl Translation", "Lcl Translation", "", "A",${move.join(",")}
		}
	}
}
Connections:  {
	C: "OO",10,20
	C: "OO",20,0
	C: "OO",30,20
	C: "OO",31,20
}
`)
}

it("FBX の辺を重複なく取り出し、配置を反映する", () => {
	const wire = readModel(fbx({ move: [10, 0, 0] }))
	expect(wire.positions.length / 3).toBe(8)
	expect(wire.lines.length / 2).toBe(12)
	expect(wire.triangles.length / 3).toBe(12)
	expect(wire.min).toEqual([9, -1, -1])
	expect(wire.max).toEqual([11, 1, 1])
	expect(wire.parts.map((p) => [p.name, p.positions.length / 9, p.uvs.length / 6])).toEqual([
		["mt_body", 8, 8],
		["髪.001", 4, 4],
	])
	expect(Array.from(wire.parts[0]!.uvs.subarray(0, 6))).toEqual([0, 0, 1, 0, 1, 1])
})

it("マテリアルの名前を表記の揺れを許して照合する", () => {
	const look = (name: string) => ({
		name,
		color: [1, 1, 1, 1] as [number, number, number, number],
		alpha: false,
		cutoff: 0.5,
		texture: null,
	})
	const found = matchLooks(
		["mt_body", "髪.001", "Costume.002", "unknown"],
		[look("tx_body"), look("髪"), look("Sio_Costume")],
	)
	expect([...found].map(([name, l]) => [name, (l as { name: string }).name])).toEqual([
		["mt_body", "tx_body"],
		["髪.001", "髪"],
		["Costume.002", "Sio_Costume"],
	])
})

it("マテリアルから色、切り抜き、テクスチャを読む", () => {
	const text = (cutoff: number, queue = -1) => `Material:
  m_CustomRenderQueue: ${queue}
  m_SavedProperties:
    m_TexEnvs:
    - _MainTex:
        m_Texture: {fileID: 2800000, guid: ${"a".repeat(32)}, type: 3}
    m_Floats:
    - _Cutoff: ${cutoff}
    m_Colors:
    - _Color: {r: 1, g: 0.5, b: 2, a: 1}
`
	expect(parseMaterial("a", text(0.5))).toEqual({
		name: "a",
		color: [1, 0.5, 1, 1],
		cutoff: 0.5,
		alpha: false,
		guid: "a".repeat(32),
	})
	expect(parseMaterial("a", text(0.001)).alpha).toBe(true)
	expect(parseMaterial("a", text(0.5, 2460)).alpha).toBe(true)
	expect(parseMaterial("a", "")).toMatchObject({ color: [1, 1, 1, 1], cutoff: 0.5, alpha: false, guid: undefined })
})

it("Z 軸が上の FBX を Y 軸が上にそろえる", () => {
	const wire = readModel(fbx({ up: 2, move: [0, 0, 5] }))
	expect(wire.min.map((v) => Math.round(v))).toEqual([-1, 4, -1])
	expect(wire.max.map((v) => Math.round(v))).toEqual([1, 6, 1])
})

it("形状を含まない FBX は空になる", () => {
	const wire = readModel(Buffer.from("; FBX 7.4.0 project file\nObjects:  {\n}\n"))
	expect([wire.positions.length, wire.lines.length]).toEqual([0, 0])
})

let lib: Library
beforeEach(() => {
	lib = new Library(tempDir())
})
afterEach(() => {
	lib.close()
})

it("zip と unitypackage の中の FBX を取り出す", async () => {
	const model = fbx()
	const pack = await unityPackage({ "Assets/A/Body.fbx": model.toString(), "Assets/A/a.png": "a" })
	const file = await lib.files.importStream(
		stream(await zip({ "A/Body.fbx": model, "A/a.png": "a", "A/A.unitypackage": pack })),
		"A.zip",
	)
	for (const [path, source] of [
		["A/Body.fbx", undefined],
		["Assets/A/Body.fbx", "A/A.unitypackage"],
	] as const) {
		const { dir, target } = await modelFile(lib, file, path, source)
		expect(readFileSync(target)).toEqual(model)
		rmSync(dir, { recursive: true, force: true })
	}
	const root = await lib.files.importStream(stream(pack), "A.unitypackage")
	const { dir, target } = await modelFile(lib, root, "Assets/A/Body.fbx", "")
	expect(readFileSync(target)).toEqual(model)
	rmSync(dir, { recursive: true, force: true })
	await expect(modelFile(lib, file, "A/a.png", undefined)).rejects.toThrow("表示に対応していない形式です。")
	expect(await modelLook(lib, file, "A/Body.fbx", undefined)).toEqual({ id: null, materials: [] })
	await expect(modelFile(lib, file, "Assets/A/None.fbx", "A/A.unitypackage")).rejects.toThrow()
})

it("unitypackage のマテリアルと参照先のテクスチャを取り出す", async () => {
	const texture = "Assets/A/Body.png"
	const mat = `Material:\n  m_SavedProperties:\n    m_TexEnvs:\n    - _MainTex:\n        m_Texture: {fileID: 2800000, guid: ${guidOf(texture)}, type: 3}\n    m_Colors:\n    - _Color: {r: 1, g: 1, b: 1, a: 1}\n`
	const pack = await unityPackage({
		"Assets/A/Body.fbx": fbx().toString(),
		[texture]: "png",
		"Assets/A/Unused.png": "png2",
		"Assets/A/Materials/tx_body.mat": mat,
		"Assets/A/Materials/hair.mat": "Material:\n  m_CustomRenderQueue: 3000\n",
	})
	const file = await lib.files.importStream(stream(await zip({ "A.unitypackage": pack })), "A.zip")
	const [look, { dir }] = await Promise.all([
		modelLook(lib, file, "Assets/A/Body.fbx", "A.unitypackage"),
		modelFile(lib, file, "Assets/A/Body.fbx", "A.unitypackage"),
	])
	rmSync(dir, { recursive: true, force: true })
	expect(look.materials.toSorted((a, b) => a.name.localeCompare(b.name))).toEqual([
		{ name: "hair", color: [1, 1, 1, 1], cutoff: 0.5, alpha: true, texture: null },
		{ name: "tx_body", color: [1, 1, 1, 1], cutoff: 0.5, alpha: false, texture: 0 },
	])
	expect(readFileSync(lookTexture(look.id!, 0), "utf8")).toBe("png")
	expect(() => lookTexture(look.id!, 1)).toThrow()
})

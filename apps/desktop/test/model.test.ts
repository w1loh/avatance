import { readFileSync, rmSync } from "node:fs"
import { afterEach, beforeEach, expect, it } from "vitest"
import { readModel } from "../app/utils/fbx"
import { matchLooks } from "../app/utils/looks"
import { readPrefabScene, unityId } from "../app/utils/prefab"
import { Library } from "../server/lib/library"
import { parseMaterial } from "../server/lib/looks"
import { parseModelMeta } from "../server/lib/prefab"
import { lookTexture, modelFile, modelLook, prefabLook } from "../server/lib/unity-assets"
import { fbx, guidOf, stream, tempDir, unityPackage, zip } from "./fixtures"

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

const MODEL = "Assets/A/Body.fbx"
const material = (color: string) => `Material:\n  m_SavedProperties:\n    m_Colors:\n    - _Color: {${color}, a: 1}\n`
const RED = "Assets/A/red.mat"
const BLUE = "Assets/A/blue.mat"
const MATERIALS = { [RED]: material("r: 1, g: 0, b: 0"), [BLUE]: material("r: 0, g: 0, b: 1") }
const ref = (id: string, path: string, type = 3) => `{fileID: ${id}, guid: ${guidOf(path)},\n    type: ${type}}`
const part = (id: number, name: string, { active = 1, enabled = 1, father = 0, materials = [RED, BLUE] } = {}) =>
	`--- !u!1 &${id}
GameObject:
  m_IsActive: ${active}
--- !u!4 &${id + 1}
Transform:
  m_GameObject: {fileID: ${id}}
  m_Father: {fileID: ${father}}
--- !u!137 &${id + 2}
SkinnedMeshRenderer:
  m_GameObject: {fileID: ${id}}
  m_Enabled: ${enabled}
  m_Materials:
${materials.map((m) => `  - ${ref("2100000", m, 2)}`).join("\n")}
  m_Mesh: ${ref(unityId("Mesh", name), MODEL)}
`
const instance = (
	id: string,
	source: string,
	changes: [target: string, property: string, value: string, to?: string][],
) =>
	`--- !u!1001 &${id}
PrefabInstance:
  m_Modification:
    m_TransformParent: {fileID: 0}
    m_Modifications:
${changes
	.map(
		([target, property, value, to]) => `    - target: ${ref(target, source)}
      propertyPath: ${property}
      value: ${value}
      objectReference: ${to ? ref("2100000", to, 2) : "{fileID: 0}"}
`,
	)
	.join("")}    m_RemovedComponents: []
  m_SourcePrefab: ${ref("100100000", source)}
`
const yaml = (body: string) => `%YAML 1.1\n%TAG !u! tag:unity3d.com,2011:\n${body}`

async function prefab(files: Record<string, string>, path: string, nodes = ["Body", "Hat", "Bag"]) {
	const model = fbx({ nodes })
	const pack = await unityPackage({ [MODEL]: model, ...MATERIALS, ...files })
	const file = await lib.files.importStream(stream(pack), "A.unitypackage")
	const look = await prefabLook(lib, file, path, "")
	const { model: scene, looks } = readPrefabScene(
		look,
		look.models.map(() => model),
	)
	return {
		width: [scene.min[0], scene.max[0]],
		parts: scene.parts.map((p) => [
			(looks.find(([name]) => name === p.name)?.[1] as { name: string } | undefined)?.name,
			p.positions.length / 9,
		]),
	}
}

it("Unity と同じ番号を名前から計算する", () => {
	expect(unityId("GameObject", "//RootNode/root")).toBe("919132149155446097")
})

it("prefab が指定するマテリアルで表示し、非表示の部品を除く", async () => {
	const path = "Assets/A/A.prefab"
	const body = yaml(
		part(1000, "Body", { materials: [BLUE, RED] }) +
			part(2000, "Hat", { active: 0 }) +
			part(3000, "Bag", { father: 2001 }),
	)
	expect(await prefab({ [path]: body }, path)).toEqual({
		width: [-1, 1],
		parts: [
			["blue", 8],
			["red", 4],
		],
	})
	const disabled = yaml(part(1000, "Body", { enabled: 0 }) + part(2000, "Hat"))
	expect((await prefab({ [path]: disabled }, path)).width).toEqual([2, 4])
	const all = yaml(part(1000, "Body", { active: 0 }) + part(2000, "Hat", { father: 1001 }))
	expect((await prefab({ [path]: all }, path)).width).toEqual([-1, 4])
	const unknown = yaml(part(1000, "Missing"))
	expect((await prefab({ [path]: unknown }, path)).width).toEqual([-1, 7])
})

it("FBX から作った prefab と、その派生の変更を反映する", async () => {
	const base = "Assets/A/Base.prefab"
	const variant = "Assets/A/Variant.prefab"
	const renderer = (name: string) => unityId("SkinnedMeshRenderer", `//RootNode/root/${name}/SkinnedMeshRenderer`)
	const object = (name: string) => unityId("GameObject", `//RootNode/root/${name}`)
	const within = (id: string, owner: string) => String((BigInt(id) ^ BigInt(owner)) & ((1n << 63n) - 1n))
	const files = {
		[base]: yaml(
			instance("5555555555", MODEL, [
				[renderer("Body"), "m_Materials.Array.data[0]", "", RED],
				[renderer("Body"), "'m_Materials.Array.data[1]'", "", RED],
				[object("Hat"), "m_IsActive", "0"],
				[object("Bag"), "m_IsActive", "0"],
			]),
		),
		[variant]: yaml(
			instance("7777777777", base, [
				[within(renderer("Body"), "5555555555"), "m_Materials.Array.data[1]", "", BLUE],
				[within(object("Hat"), "5555555555"), "m_IsActive", "1"],
			]),
		),
	}
	expect(await prefab(files, base)).toEqual({ width: [-1, 1], parts: [["red", 12]] })
	const changed = await prefab(files, variant)
	expect(changed.width).toEqual([-1, 4])
	expect(changed.parts.slice(0, 2)).toEqual([
		["red", 8],
		["blue", 4],
	])
})

it("表示できない prefab は理由を伝える", async () => {
	const path = "Assets/A/A.prefab"
	const loop = yaml(instance("5", path, []))
	await expect(prefab({ [path]: loop }, path)).rejects.toThrow("この prefab が使う FBX は")
	await expect(prefab({}, MODEL)).rejects.toThrow("表示に対応していない形式です。")
	const outside = yaml(part(1000, "Body").replaceAll(guidOf(MODEL), "f".repeat(32)))
	await expect(prefab({ [path]: outside }, path)).rejects.toThrow("この prefab が使う FBX は")
})

it("FBX の設定から番号の表、割り当て、倍率を読む", () => {
	const guid = "a".repeat(32)
	expect(
		parseModelMeta(`ModelImporter:
  internalIDToNameTable:
  - first:
      43: 4300002
    second: "\\u9AEA"
  externalObjects:
  - first:
      type: UnityEngine:Material
      assembly: UnityEngine.CoreModule
      name: mt_body
    second: {fileID: 2100000, guid: ${guid}, type: 2}
  meshes:
    globalScale: 0.5
`),
	).toEqual({ scale: 0.5, ids: { "43:髪": "4300002" }, remap: { mt_body: guid } })
	expect(parseModelMeta("  fileIDToRecycleName:\n    100000: Body\n    4300000: Body\n").ids).toEqual({
		"1:Body": "100000",
		"43:Body": "4300000",
	})
})

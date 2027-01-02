import { readFileSync, rmSync } from "node:fs"
import { afterEach, beforeEach, expect, it } from "vitest"
import { adjust, frameOf, poseOf, newEdits, valueAt, type Actor, type Edits } from "../app/utils/clip"
import { follow, rigOf } from "../app/utils/humanoid"
import { matchLooks } from "../app/utils/looks"
import { readModel } from "../app/utils/mesh"
import type { Bone } from "../app/utils/model-file"
import { MOTIONS } from "../app/utils/motions"
import { poseAt, spread } from "../app/utils/pose"
import { readPrefabScene } from "../app/utils/prefab"
import { loadBuiltin } from "../app/utils/recording"
import { unityId } from "../app/utils/unity-id"
import { parseClip } from "../server/lib/clips"
import { Library } from "../server/lib/library"
import { parseMaterial } from "../server/lib/looks"
import { parseModelMeta } from "../server/lib/model-meta"
import { readPrefab } from "../server/lib/prefab"
import { lookTexture, modelFile, modelLook, prefabLook } from "../server/lib/unity-assets"
import { fbx, figure, guidOf, stream, tempDir, unityPackage, zip } from "./fixtures"

it("FBX の辺を重複なく取り出し、配置を反映する", () => {
	const wire = readModel(fbx({ move: [10, 0, 0] }))
	expect(wire.positions.length / 3).toBe(8)
	expect(wire.lines.length / 2).toBe(12)
	expect(wire.triangles.length / 3).toBe(12)
	expect(wire.min).toEqual([9, -1, -1])
	expect(wire.max).toEqual([11, 1, 1])
	expect(wire.parts.map((p) => [p.name, p.points.length / 3, p.uvs.length / 6])).toEqual([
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

async function prefab(files: Record<string, string>, path: string, model = fbx({ nodes: ["Body", "Hat", "Bag"] })) {
	const pack = await unityPackage({ [MODEL]: model, ...MATERIALS, ...files })
	const file = await lib.files.importStream(stream(pack), "A.unitypackage")
	const look = await prefabLook(lib, file, path, "")
	const {
		model: scene,
		looks,
		actors,
		clips,
	} = readPrefabScene(
		look,
		look.models.map(() => model),
	)
	return {
		width: [scene.min[0], scene.max[0]],
		clips: clips.map((clip) => ({ path: clip.path, ...frameOf(poseOf(actors, clip, clip.length)) })),
		shown: frameOf(poseOf(actors)).shown,
		weights: frameOf(poseOf(actors)).weights,
		parts: scene.parts
			.filter((p) => frameOf(poseOf(actors)).shown[p.mesh])
			.map((p) => [
				(looks.find(([name]) => name === p.name)?.[1] as { name: string } | undefined)?.name,
				p.points.length / 3,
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
	expect(await prefab({ [path]: body }, path)).toMatchObject({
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
	expect(await prefab(files, base)).toMatchObject({ width: [-1, 1], parts: [["red", 12]] })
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
	await expect(prefab({ [path]: loop }, path)).rejects.toThrow("表示できる FBX など")
	await expect(prefab({}, MODEL)).rejects.toThrow("表示に対応していない形式です。")
	const outside = yaml(part(1000, "Body").replaceAll(guidOf(MODEL), "f".repeat(32)))
	await expect(prefab({ [path]: outside }, path)).rejects.toThrow("表示できる FBX など")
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

const recordings = new Map(await Promise.all(MOTIONS.map(async ({ id }) => [id, await loadBuiltin(id)] as const)))
const takeOf = (id: string) => recordings.get(id)!.takes.get(id)!
const motionOf = (id: string) => MOTIONS.find((m) => m.id === id)!

function posed(id: string, time = 0) {
	const model = readModel(figure())
	const rig = rigOf(model.bones)!
	const bones = spread(rig, poseAt(rig, motionOf(id), recordings.get(id)!, time)!)
	const place = (point: number) => {
		const m = bones.subarray(model.joints[point * 4]! * 16)
		const [x, y, z] = model.positions.subarray(point * 3, point * 3 + 3)
		return [0, 1, 2].map((r) => m[r]! * x! + m[4 + r]! * y! + m[8 + r]! * z! + m[12 + r]!)
	}
	const middle = (name: string) => {
		const bone = model.bones.findIndex((b) => b.name === name)
		const points = Array.from({ length: model.positions.length / 3 }, (_, i) => i).filter(
			(i) => model.joints[i * 4] === bone,
		)
		return [0, 1, 2].map((axis) => points.reduce((sum, p) => sum + place(p)[axis]!, 0) / points.length)
	}
	const heights = Array.from({ length: model.positions.length / 3 }, (_, i) => place(i)[1]!)
	return { middle, floor: Math.min(...heights), values: [...bones] }
}

it("衣装の骨をアバターの姿勢に合わせる", () => {
	const { bones } = readModel(figure())
	const rig = rigOf(bones)!
	const pose = poseAt(rig, motionOf("walk"), recordings.get("walk")!, 0.3)!
	const body = spread(rig, pose)
	const at = (list: Bone[], values: Float32Array, name: string) => {
		const i = list.findIndex((b) => b.name === name)
		return [...values.subarray(i * 16, i * 16 + 16)]
	}
	const root: Bone = { name: "", parent: -1, position: [0, 0, 0] }
	const hat: Bone[] = [
		root,
		{ name: "Head", parent: 0, position: [0, 140, 0] },
		{ name: "Ribbon", parent: 1, position: [0, 150, 0] },
	]
	const worn = spread(follow(rig, hat), pose)
	expect(at(hat, worn, "Head")).toEqual(at(bones, body, "Head"))
	expect(at(hat, worn, "Ribbon")).toEqual(at(bones, body, "Head"))
	const coat = bones.map((bone) => ({ ...bone, position: bone.position.map((v) => v + 1) as Bone["position"] }))
	expect(spread(follow(rig, coat), pose)).toEqual(body)
})

it("手動の調整をアニメーションより優先する", () => {
	const shapes = ["a", "constructor"]
	const actor = (name: string): Actor => ({ path: [name], off: [], enabled: true, weights: [10, 20], shapes })
	const actors = [actor("Body"), actor("toString")]
	const frame = {
		shown: [true, false],
		weights: [
			[100, 20],
			[0, 0],
		],
	}
	expect(adjust(frame, actors, newEdits())).toEqual(frame)
	const edits: Edits = { shown: new Map([["Body", false]]), weights: new Map([["Body", new Map([["a", 0]])]]) }
	expect(adjust(frame, actors, edits)).toEqual({
		shown: [false, false],
		weights: [
			[0, 20],
			[0, 0],
		],
	})
})

it("骨の名前から人型を判別する", () => {
	const names = (list: string[]) =>
		rigOf([
			{ name: "", parent: -1, position: [0, 0, 0] },
			...list.map((name, i): Bone => {
				const x = /R_|Right/.test(name) ? -1 : 1
				return { name, parent: i ? 1 : 0, position: [x, i, 0] }
			}),
		])?.roles.slice(1)
	expect(names(["Hips", "Left leg", "Right leg", "Left knee", "Head_end", "Skirt.L"])).toEqual([
		"hips",
		"upperLegL",
		"upperLegR",
		"lowerLegL",
		undefined,
		undefined,
	])
	expect(names(["mixamorig:Hips", "mixamorig:LeftUpLeg", "mixamorig:RightUpLeg", "mixamorig:LeftLeg"])).toEqual([
		"hips",
		"upperLegL",
		"upperLegR",
		"lowerLegL",
	])
	expect(names(["root", "L_UpperArm", "R_UpperArm", "upper_arm.L.001"])).toEqual([
		undefined,
		"upperArmL",
		"upperArmR",
		"upperArmL",
	])
	expect(names(["Armature", "Ribbon.L", "Ribbon.R"])).toBeUndefined()
})

it("姿勢と動きを人型に反映し、足を床にそろえる", () => {
	expect(posed("spread").middle("Hand.L")[1]).toBeCloseTo(130, 0)
	const stand = posed("stand")
	expect(stand.middle("Hand.L")[1]).toBeLessThan(95)
	const [left, right] = [stand.middle("Hand.L")[0]!, -stand.middle("Hand.R")[0]!]
	expect(Math.abs(left - right)).toBeLessThan(1)
	expect(Math.max(left, right)).toBeLessThan(35)
	expect(posed("wave", 1).middle("Hand.R")[1]).toBeGreaterThan(145)
	const sit = posed("sit")
	expect(sit.middle("Hips")[1]).toBeLessThan(75)
	expect(sit.middle("Foot.L")[2]).toBeGreaterThan(15)
	const { length } = takeOf("walk")
	const stride = (time: number) => {
		const { middle } = posed("walk", time)
		return ["Foot", "Hand"].map((name) => middle(`${name}.L`)[2]! - middle(`${name}.R`)[2]!)
	}
	const steps = Array.from({ length: 12 }, (_, i) => stride((length * i) / 12)).sort((p, q) => p[0]! - q[0]!)
	expect(steps[0]![0]).toBeLessThan(-30)
	expect(steps[11]![0]).toBeGreaterThan(30)
	expect(steps[0]![1]).toBeGreaterThan(0)
	expect(steps[11]![1]).toBeLessThan(0)
	for (const { id } of MOTIONS) {
		const take = takeOf(id)
		const samples = Array.from({ length: 24 }, (_, i) => posed(id, (take.length * i) / 24))
		expect(samples.every(({ values }) => values.every(Number.isFinite))).toBe(true)
		const floor = Math.abs(Math.min(...samples.map((sample) => sample.floor)))
		expect(id === "lie" || floor < 4, id).toBe(true)
		const [end, start] = [posed(id, take.length - 1e-6).values, posed(id).values]
		expect(Math.max(...end.map((v, i) => Math.abs(v - start[i]!))), id).toBeLessThan(3)
	}
})

const curve = (attribute: string, path: string, type: number, keys: [number, number][]) => `  - serializedVersion: 2
    curve:
      serializedVersion: 2
      m_Curve:
${keys
	.map(
		([time, value]) => `      - serializedVersion: 3
        time: ${time}
        value: ${value}
        inSlope: 0
        outSlope: 0
        tangentMode: 0
`,
	)
	.join("")}      m_PreInfinity: 2
    attribute: ${attribute}
    path: ${path}
    classID: ${type}
    script: {fileID: 0}
`
const anim = (...curves: string[]) =>
	`%YAML 1.1\n--- !u!74 &7400000\nAnimationClip:\n  m_FloatCurves:\n${curves.join("")}  m_PPtrCurves: []\n  m_EditorCurves:\n${curves.join("")}`

it("アニメーションから表情と表示の切り替えを読む", () => {
	const clip = parseClip(
		"a.anim",
		anim(
			curve('"blendShape.\\u7B11\\u9854"', "Body", 137, [
				[0, 0],
				[1, 100],
			]),
			curve("m_IsActive", "Costume/Hat", 1, [
				[0, 1],
				[1, 1],
			]),
			curve("material._Hue", "Body", 137, [[0, 1]]),
		),
	)
	expect(clip).toEqual({
		path: "a.anim",
		length: 1,
		curves: [
			{ target: "shape", name: "笑顔", path: "Body", keys: [0, 0, 0, 0, 1, 100, 0, 0] },
			{ target: "object", name: "", path: "Costume/Hat", keys: [0, 1, 0, 0] },
		],
	})
	const { keys } = clip!.curves[0]!
	expect([-1, 0, 0.5, 1, 2].map((time) => valueAt(keys, time))).toEqual([0, 0, 50, 100, 100])
	expect(valueAt([0, 0, null, null, 1, 1, null, null], 0.9)).toBe(0)
	expect(parseClip("b.anim", anim(curve("RootT.x", "", 95, [[0, 1]])))).toBeNull()
})

it("prefab に合うアニメーションだけを選び、部品に反映する", async () => {
	const path = "Assets/A/A.prefab"
	const named = (body: string, names: string[]) =>
		names.reduce(
			(text, name) => text.replace("GameObject:\n  m_IsActive", `GameObject:\n  m_Name: ${name}\n  m_IsActive`),
			body,
		)
	const root =
		"--- !u!1 &10\nGameObject:\n  m_Name: Costume\n  m_IsActive: 1\n--- !u!4 &11\nTransform:\n  m_GameObject: {fileID: 10}\n  m_Father: {fileID: 0}\n"
	const parts = part(1000, "Body", { father: 11 }) + part(2000, "Hat", { father: 11, active: 0 })
	const result = await prefab(
		{
			[path]: yaml(root + named(parts, ["Body", "Hat"])),
			"Assets/A/hat.anim": anim(
				curve("m_IsActive", "Costume/Hat", 1, [[0, 1]]),
				curve("m_Enabled", "Body", 137, [[0, 0]]),
			),
			"Assets/A/other.anim": anim(curve("m_IsActive", "Shoes", 1, [[0, 1]])),
		},
		path,
	)
	expect(result.shown).toEqual([true, false])
	expect(result.clips).toEqual([{ path: "Assets/A/hat.anim", shown: [false, true], weights: [[], []] }])
})

it("シェイプキーの初期値と、アニメーションの値を反映する", async () => {
	const path = "Assets/A/A.prefab"
	const body = yaml(part(1000, "Body", { materials: [RED] })).replace("GameObject:", "GameObject:\n  m_Name: Body")
	const result = await prefab(
		{
			[path]: body.replace("  m_Mesh:", "  m_BlendShapeWeights:\n  - 30\n  m_Mesh:"),
			"Assets/A/smile.anim": anim(curve("blendShape.smile", "Body", 137, [[0, 100]])),
		},
		path,
		figure(),
	)
	expect(result.weights).toEqual([[30]])
	expect(result.clips.map(({ weights }) => weights)).toEqual([[[100]]])
})

it("細工された prefab とアニメーションでも、短時間で読み終える", () => {
	const many = (text: string) => text.repeat(20_000)
	const source = `  m_SourcePrefab: ${ref("1", MODEL)}\n`
	const isModel = (guid: string) => guid === guidOf(MODEL)
	const started = performance.now()
	for (const body of [
		many("    - target: {fileID: 1}\n      propertyPath: m_Name\n      value: a\n"),
		many("{fileID: 1 "),
		many("\n"),
		many("  m_Materials:\n  - {"),
	])
		for (const type of [1001, 137])
			readPrefab("root", () => `--- !u!${type} &5\nObject:\n${source}${body}`, isModel)
	parseClip("a.anim", anim(`  - curve:\n${many("\n")}${curve("m_IsActive", "a", 1, [[0, 1]])}`))
	parseMaterial("a", many("\n"))
	expect(performance.now() - started).toBeLessThan(3000)
})

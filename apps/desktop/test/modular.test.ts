import { join } from "node:path"
import { afterEach, beforeEach, expect, it } from "vitest"
import { newEdits, poseOf } from "../app/utils/clip"
import { follow, rigOf } from "../app/utils/humanoid"
import { identity, translation } from "../app/utils/matrix"
import type { Bone } from "../app/utils/model-file"
import { spread } from "../app/utils/pose"
import { readPrefabScene } from "../app/utils/prefab"
import { newReactor, restOf, type Wearer } from "../app/utils/reactor"
import { Library } from "../server/lib/library"
import { itemsAt, numberAt, readFields, textAt } from "../server/lib/modular/fields"
import { prefabLook } from "../server/lib/unity-assets"
import { guidOf, stream, tempDir, unityMesh, unityPackage } from "./fixtures"
import { change, instance, ref, renderer, spot, yaml } from "./unity-yaml"

let lib: Library
beforeEach(() => {
	lib = new Library(join(tempDir(), "data"))
})
afterEach(() => lib.close())

const meshAt = (name: string) => `Assets/A/${name}.asset`
const NAMES = ["Body", "Coat", "Dress", "Inner", "HatMesh"]
const AVATAR = "Assets/A/Avatar.prefab"
const OUTFIT = "Assets/A/Outfit.prefab"
const SCRIPTS = {
	shapes: "2db441f589c3407bb6fb5f02ff8ab541",
	sync: "6fd7cab7d93b403280f2f9da978d8a4f",
	objects: "a162bb8ec7e24a5abcf457887f1df3fa",
	materials: "0adf335711644e34b6c635e94ae61fa7",
	swaps: "b259b73280ead4e4fbbdafc5e29175d1",
	proxy: "42581d8044b64899834d3d515ab3a144",
	merge: "2df373bf91cf30b4bbd495e11cb1a2ec",
	menu: "3b29d45007c5493d926d2cd45a489529",
}
const component = (id: number, host: number, kind: keyof typeof SCRIPTS, body: string) => `--- !u!114 &${id}
MonoBehaviour:
  m_GameObject: {fileID: ${host}}
  m_Script: {fileID: 11500000, guid: ${SCRIPTS[kind]}, type: 3}
${body}`
const object = (path: string, id = 0) =>
	`  - Object:\n      referencePath: ${path}\n      targetObject: {fileID: ${id}}\n`
const shape = (path: string, value: number, type = 1, id = 0) =>
	`  m_inverted: 0\n  m_shapes:\n${object(path, id)}    ShapeName: "\\u7B11\\u9854"\n    ChangeType: ${type}\n    Value: ${value}\n`
const menu = (chosen: number, { parameter = "", synced = 1, value = 1, auto = 1, type = 102 } = {}) =>
	`  Control:\n    name: x\n    type: ${type}\n    parameter:\n      name: ${parameter}\n    value: ${value}\n  isSynced: ${synced}\n  isDefault: ${chosen}\n  automaticValue: ${auto}\n`
const part = (id: number, name: string, father: number) =>
	spot(id, name, father) + renderer(id, ref(4300000, meshAt(name)))
const material = (name: string) => yaml(`--- !u!21 &2100000\nMaterial:\n  m_Name: ${name}\n`)

async function load(files: Record<string, string>, path = AVATAR) {
	const pack = await unityPackage({
		...Object.fromEntries(NAMES.map((name) => [meshAt(name), unityMesh()])),
		"Assets/A/red.mat": material("red"),
		"Assets/A/blue.mat": material("blue"),
		...files,
	})
	const file = await lib.files.importStream(stream(pack), "A.unitypackage")
	const look = await prefabLook(lib, file, path, "")
	const scene = readPrefabScene(
		look,
		look.models.map(() => new Uint8Array(Buffer.from(unityMesh()))),
	)
	return { look, scene }
}
function restIn(wearers: Wearer[]) {
	return restOf(wearers).frames.map(({ shown, weights }, i) =>
		Object.fromEntries(wearers[i]!.actors.map((a, k) => [a.path.at(-1), shown[k] ? weights[k]![0] : null])),
	)
}
const avatar = (rest = "") => yaml(spot(100, "Avatar", 0) + part(200, "Body", 101) + part(300, "Coat", 101) + rest)

it("部品の設定を、項目の経路ごとに読む", () => {
	const fields = readFields(
		`--- !u!114 &1\nMonoBehaviour:\n${shape("Body/Head", 40)}  label: "a: b\n    c"\n  empty: []\n  last: 3\n`,
	)
	const [at] = itemsAt(fields, "m_shapes")
	expect(textAt(fields, at!("Object.referencePath"))).toBe("Body/Head")
	expect(textAt(fields, at!("ShapeName"))).toBe("笑顔")
	expect(numberAt(fields, at!("Value"))).toBe(40)
	expect([textAt(fields, "label"), numberAt(fields, "last")]).toEqual(["a: b c", 3])
	expect(itemsAt(fields, "empty")).toEqual([])
})

it("Shape Changer は、付けた部品を表示している間だけ素体を縮める", async () => {
	const { scene } = await load({ [AVATAR]: avatar(component(390, 300, "shapes", shape("Body", 80))) })
	expect(restIn([scene])).toEqual([{ Body: 80, Coat: 0 }])
	const edits = newEdits()
	edits.shown.set("Avatar/Coat", false)
	expect(restIn([{ ...scene, edits }])).toEqual([{ Body: 0, Coat: null }])
	edits.shown.clear()
	edits.weights.set("Avatar/Body", new Map([["笑顔", 15]]))
	expect(restIn([{ ...scene, edits }])).toEqual([{ Body: 15, Coat: 0 }])
	const inverted = avatar(component(390, 300, "shapes", shape("Body", 80, 0).replace("inverted: 0", "inverted: 1")))
	expect(restIn([(await load({ [AVATAR]: inverted })).scene])).toEqual([{ Body: 0, Coat: 0 }])
})

it("衣装の設定は、着せたアバターに効き、脱ぐと戻る", async () => {
	const outfit = yaml(
		spot(100, "Outfit", 0) + part(300, "Dress", 101) + component(390, 300, "shapes", shape("Body", 0, 0)),
	)
	const worn = (await load({ [OUTFIT]: outfit }, OUTFIT)).scene
	const { scene } = await load({ [AVATAR]: avatar() })
	expect(restIn([scene, worn])).toEqual([{ Body: 100, Coat: 0 }, { Dress: 0 }])
	expect(restIn([scene])).toEqual([{ Body: 0, Coat: 0 }])
})

it("prefab の上書きで変えた設定と、参照先の部品を使う", async () => {
	const outfit = yaml(
		spot(100, "Outfit", 0) +
			part(300, "Dress", 101) +
			part(400, "Inner", 101) +
			component(390, 300, "shapes", shape("old/name", 10, 1, 400)),
	)
	const data = "m_shapes.Array.data[0]"
	const outer = (edit: string) =>
		avatar(instance(900, OUTFIT, edit, 101)).replace(
			"m_Modifications:\n    m_Removed",
			"m_Modifications: []\n    m_Removed",
		)
	const own = await load({ [OUTFIT]: outfit, [AVATAR]: outer(change(390, OUTFIT, `${data}.Value`, 70)) })
	expect(restIn([own.scene])).toEqual([{ Body: 0, Coat: 0, Dress: 0, Inner: 70 }])
	const edits =
		change(390, OUTFIT, `${data}.Object.targetObject`, "", "{fileID: 200}") + change(390, OUTFIT, "m_inverted", 0)
	const moved = await load({ [OUTFIT]: outfit, [AVATAR]: outer(edits) })
	expect(restIn([moved.scene])).toEqual([{ Body: 10, Coat: 0, Dress: 0, Inner: 0 }])
})

it("prefab の上書きで増やした項目は、直前の項目を引き継いで変更だけを反映する", async () => {
	const outfit = yaml(
		spot(100, "Outfit", 0) + part(300, "Dress", 101) + component(390, 300, "shapes", shape("Outfit/Dress", 30)),
	)
	const grow = (size: number) =>
		change(390, OUTFIT, "m_shapes.Array.data[1].Object.referencePath", "Body") +
		change(390, OUTFIT, "m_shapes.Array.size", size) +
		change(390, OUTFIT, "m_shapes.Array.data[0].Value", 50)
	const outer = (size: number) => ({
		[OUTFIT]: outfit,
		[AVATAR]: avatar(instance(900, OUTFIT, grow(size), 101)),
	})
	const two = await load(outer(2))
	expect(restIn([two.scene])).toEqual([{ Body: 30, Coat: 0, Dress: 50 }])
	const many = await load(outer(1e9))
	expect(many.look.reactions[0]!.effects).toHaveLength(1024)
})

it("閉じない文字列や長い値があっても、読み取りが止まらない", () => {
	const text = `  a: "${`x\n${"    y".repeat(50)}\n`.repeat(10_000)}`
	const { values } = readFields(text)
	expect(values.get("a")!.length).toBeLessThan(10_000)
})

it("Object Toggle と、その結果で変わる設定を順に反映する", async () => {
	const toggle = `  m_objects:\n${object("Coat")}    Active: 0\n`
	const files = (rest: string) => ({
		[AVATAR]: avatar(
			spot(500, "Switch", 101) +
				component(590, 500, "objects", toggle) +
				component(390, 300, "shapes", shape("Body", 80)) +
				rest,
		),
	})
	expect(restIn([(await load(files(""))).scene])).toEqual([{ Body: 0, Coat: null }])
	const off = await load(files(component(591, 500, "menu", menu(0))))
	expect(restIn([off.scene])).toEqual([{ Body: 80, Coat: 0 }])
	const on = await load(files(component(591, 500, "menu", menu(1))))
	expect(restIn([on.scene])).toEqual([{ Body: 0, Coat: null }])
})

it("Blendshape Sync は、変えた後の値に合わせる", async () => {
	const key = (time: number, value: number) =>
		`      - serializedVersion: 3\n        time: ${time}\n        value: ${value}\n        inSlope: 0.5\n        outSlope: 0.5\n`
	const sync = `  Bindings:\n  - ReferenceMesh:\n      referencePath: Body\n      targetObject: {fileID: 0}\n    Blendshape: "\\u7B11\\u9854"\n    LocalBlendshape: \n    RemapCurveIsValid: 1\n    RemapCurve:\n      serializedVersion: 2\n      m_Curve:\n${key(0, 0)}${key(100, 50)}`
	const { scene } = await load({ [AVATAR]: avatar(component(390, 300, "sync", sync)) })
	const edits = newEdits()
	edits.weights.set("Avatar/Body", new Map([["笑顔", 60]]))
	const [frame] = restIn([{ ...scene, edits }])
	expect(frame!.Coat).toBeCloseTo(30)
	const react = newReactor([scene])
	expect(react([poseOf(scene.actors)]).frames[0]!.weights).toEqual([[0], [0]])
})

it("Material Setter と Material Swap の色を使う", async () => {
	const [red, blue] = ["red", "blue"].map(
		(name) => `{fileID: 2100000, guid: ${guidOf(`Assets/A/${name}.mat`)}, type: 2}`,
	)
	const setter = `  m_objects:\n${object("Body")}    Material: ${blue}\n    MaterialIndex: 1\n`
	const swap = `  m_root:\n    referencePath: Coat\n    targetObject: {fileID: 0}\n  m_swaps:\n  - From: ${red}\n    To: ${blue}\n`
	const both = `  m_Materials:\n  - ${red}\n  - ${red}\n  m_Bones: []\n`
	const { look, scene } = await load({
		[AVATAR]: avatar(component(390, 300, "materials", setter) + component(391, 300, "swaps", swap)).replaceAll(
			"  m_Bones: []\n",
			both,
		),
	})
	const names = scene.model.parts.map((p) => look.materials[Number(p.name.split(":")[1])]?.name)
	expect(names).toEqual(["red", "blue", "blue"])
})

it("メニューから作られる同期パラメーターを数える", async () => {
	const switches = (...items: string[]) =>
		avatar(
			items
				.map(
					(item, i) =>
						spot(500 + i * 10, `Switch${i}`, 101) +
						component(505 + i * 10, 500 + i * 10, "menu", item) +
						component(506 + i * 10, 500 + i * 10, "shapes", shape("Body", 1)),
				)
				.join(""),
		)
	const bitsOf = async (...items: string[]) => {
		const { look } = await load({ [AVATAR]: switches(...items) })
		expect(look.dynamic).toBe(false)
		return look.synced.map((p) => p.bits)
	}
	expect(await bitsOf(menu(1), menu(0), menu(0, { synced: 0 }), menu(0, { type: 103 }))).toEqual([1, 1])
	const same = { parameter: "Color" }
	expect(await bitsOf(menu(1, same), menu(0, same))).toEqual([1])
	expect(await bitsOf(menu(1, same), menu(0, same), menu(0, same))).toEqual([8])
	expect(await bitsOf(menu(0, { parameter: "Size", auto: 0, value: 0.5 }))).toEqual([8])
})

it("Merge Armature の付け足した名前を外し、Bone Proxy の先の骨に付いて動く", async () => {
	const merge = `  mergeTarget:\n    referencePath: Armature\n    targetObject: {fileID: 0}\n  prefix: X_\n  suffix: _Y\n`
	const proxy = "  boneReference: 10\n  subPath: \n  attachmentMode: 1\n  matchScale: 0\n"
	const files = {
		[OUTFIT]: yaml(
			spot(100, "Outfit", 0) +
				spot(200, "Armature", 101) +
				spot(210, "X_Hips_Y", 201) +
				spot(220, "X_LeftFoot_Y", 211) +
				spot(300, "Dress", 101) +
				renderer(300, ref(4300000, meshAt("Dress")), [211, 221]) +
				component(290, 200, "merge", merge) +
				spot(400, "Hat", 101, [0, 0.2, 0]) +
				part(410, "HatMesh", 401) +
				component(490, 400, "proxy", proxy),
		),
	}
	const { model } = (await load(files, OUTFIT)).scene
	const named = model.bones.filter((b) => b.name)
	expect(named.map((b) => b.name)).toEqual(expect.arrayContaining(["Hips", "LeftFoot", "Head"]))

	const at = (name: string, parent: number, x: number, y: number): Bone => ({
		name,
		parent,
		position: [x, y, 0],
		world: translation([x, y, 0]),
	})
	const rig = rigOf([
		{ name: "", parent: -1, position: [0, 0, 0], world: identity() },
		at("Hips", 0, 0, 90),
		at("UpperLeg.L", 1, 8, 85),
		at("UpperLeg.R", 1, -8, 85),
		at("Head", 1, 0, 150),
	])!
	const worn = follow(rig, model.bones)
	const hat = model.bones.findIndex((b) => b.snap)
	const moved = (pose: Parameters<typeof spread>[1]) =>
		Array.from(spread(worn, pose).slice(hat * 16 + 12, hat * 16 + 15), (v) => Math.round(v) + 0)
	expect(moved(null)).toEqual([0, 130, 0])
	expect(moved(new Map([["head", translation([5, 0, 0])]]))).toEqual([5, 130, 0])
})

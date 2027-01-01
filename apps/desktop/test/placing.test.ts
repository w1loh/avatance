import { join } from "node:path"
import { afterEach, beforeEach, expect, it } from "vitest"
import { rigOf } from "../app/utils/humanoid"
import { readModelStats } from "../app/utils/mesh"
import { openModel } from "../app/utils/model-file"
import { readPrefabScene } from "../app/utils/prefab"
import { mixId, unityId } from "../app/utils/unity-id"
import { Library } from "../server/lib/library"
import { prefabLook } from "../server/lib/unity-assets"
import { fbx, guidOf, stream, tempDir, unityMesh, unityPackage } from "./fixtures"

let lib: Library
beforeEach(() => {
	lib = new Library(join(tempDir(), "data"))
})
afterEach(() => lib.close())

const MODEL = "Assets/A/Body.fbx"
const SWAP = "Assets/A/Head.asset"
const PREFAB = "Assets/A/A.prefab"
const OUTER = "Assets/A/B.prefab"
const yaml = (body: string) => `%YAML 1.1\n%TAG !u! tag:unity3d.com,2011:\n${body}`
const ref = (id: string | number, path: string) => `{fileID: ${id}, guid: ${guidOf(path)}, type: 3}`
const spot = (id: number, name: string, father: number, [x, y, z] = [0, 0, 0], scale = 1) => `--- !u!1 &${id}
GameObject:
  m_Name: ${name}
  m_IsActive: 1
--- !u!4 &${id + 1}
Transform:
  m_GameObject: {fileID: ${id}}
  m_LocalRotation: {x: 0, y: 0, z: 0, w: 1}
  m_LocalPosition: {x: ${x}, y: ${y}, z: ${z}}
  m_LocalScale: {x: ${scale}, y: ${scale}, z: ${scale}}
  m_Father: {fileID: ${father}}
`
const renderer = (id: number, mesh: string, bones: number[] = []) => `--- !u!137 &${id + 2}
SkinnedMeshRenderer:
  m_GameObject: {fileID: ${id}}
  m_Enabled: 1
  m_Mesh: ${mesh}
  m_Bones:${bones.length ? "" : " []"}
${bones.map((bone) => `  - {fileID: ${bone}}\n`).join("")}`
const instance = (id: number, source: string, changes: string, father = 0) => `--- !u!1001 &${id}
PrefabInstance:
  m_Modification:
    m_TransformParent: {fileID: ${father}}
    m_Modifications:
${changes}    m_RemovedComponents: []
  m_SourcePrefab: ${ref(100100000, source)}
`
const change = (
	target: string | number,
	source: string,
	property: string,
	value: number | string,
	to = "{fileID: 0}",
) =>
	`    - target: ${ref(target, source)}\n      propertyPath: ${property}\n      value: ${value}\n      objectReference: ${to}\n`

async function load(files: Record<string, string>, path = PREFAB) {
	const all: Record<string, string> = { [MODEL]: fbx().toString(), [SWAP]: unityMesh(), ...files }
	const file = await lib.files.importStream(stream(await unityPackage(all)), "A.unitypackage")
	const look = await prefabLook(lib, file, path, "")
	const scene = readPrefabScene(
		look,
		look.models.map((m) => new Uint8Array(Buffer.from(all[m.path]!))),
	)
	const round = (v: number[]) => v.map((n) => Math.round(n * 100) / 100 + 0)
	return { look, scene, min: round(scene.model.min), max: round(scene.model.max) }
}

it("Unity のメッシュを読む", () => {
	const data = new Uint8Array(Buffer.from(unityMesh()))
	const { model, stats } = readModelStats(data)
	expect(stats).toEqual([{ triangles: 2, slots: 2, skinned: true, copies: 1 }])
	expect([...model.triangles]).toEqual([2, 1, 0, 3, 2, 0])
	const [mesh] = openModel(data).meshes
	expect([...mesh!.surface.points].slice(3, 6)).toEqual([-1, 0, 0])
	expect(mesh!.surface.uvOf(3, 0)).toEqual([0.75, 0.5])
	expect(mesh!.skin!.joints).toEqual([[1], [1], [2], [2]])
	expect(mesh!.shapes).toEqual([{ name: "笑顔", points: Uint32Array.of(2), deltas: Float32Array.of(-0.5, 0, 0) }])
	expect(() => openModel(new Uint8Array(Buffer.from(unityMesh({ compressed: 1 }))))).toThrow("読み取れません")
})

const mesh = ref(unityId("Mesh", "Cube"), MODEL)
const body = (shift: number[], scale = 1) =>
	yaml(
		spot(100, "素体", 0, [5, 5, 5]) +
			spot(200, "Cube", 101, shift, scale) +
			renderer(200, mesh) +
			spot(300, "首", 101) +
			spot(400, "頭", 301, [0, 1, 0]),
	)

it("部品の位置と大きさを反映し、全体の置き場所は反映しない", async () => {
	const still = await load({ [PREFAB]: body([0, 0, 0]) })
	const moved = await load({ [PREFAB]: body([0.1, 0.2, 0], 2) })
	const size = still.max.map((v, i) => v - still.min[i]!)
	expect(moved.max.map((v, i) => Math.round(v - moved.min[i]!))).toEqual(size.map((v) => Math.round(v * 2)))
	const middle = ({ min, max }: typeof still, i: number) => (min[i]! + max[i]!) / 2
	expect(middle(moved, 0) - middle(still, 0) * 2).toBeCloseTo(-10)
	expect(middle(moved, 1) - middle(still, 1) * 2).toBeCloseTo(20)
})

it("外側の prefab での移動と、差し替えたメッシュを反映する", async () => {
	const files = {
		[PREFAB]: body([0, 0, 0]).replace("  m_Bones: []\n", "  m_Bones:\n  - {fileID: 301}\n  - {fileID: 401}\n"),
		[OUTER]: yaml(
			instance(
				900,
				PREFAB,
				change(202, PREFAB, "m_Mesh", "", ref(4300000, SWAP)) +
					change(401, PREFAB, "m_LocalPosition.y", 1.5) +
					change(401, PREFAB, "m_LocalScale.x", 2),
			),
		),
	}
	const { look, scene, min, max } = await load(files, OUTER)
	expect(look.models.map((m) => m.path)).toEqual([SWAP])
	expect(scene.stats).toEqual([{ triangles: 2, slots: 2, skinned: true, copies: 1 }])
	expect([min, max]).toEqual([
		[-200, 0, 0],
		[0, 150, 0],
	])
	expect(scene.model.bones.filter((b) => b.name).map((b) => [b.name, b.position.map(Math.round)[1]])).toEqual([
		["首", 0],
		["頭", 150],
	])
	expect([...scene.model.meshes[0]!.shapes[0]!.deltas]).toEqual([-100, 0, 0])
})

it("FBX を直接使う prefab でも、中の部品の移動と差し替えを反映する", async () => {
	const own = async (move: string) => {
		const files = {
			[MODEL]: fbx({ nodes: ["Cube", "Ball"] }).toString(),
			[PREFAB]: yaml(instance(500, MODEL, move)),
		}
		return load(files)
	}
	const inner = unityId("Transform", "//RootNode/root/Cube/Transform")
	const outer = unityId("Transform", "//RootNode/root/Transform")
	const before = await own("")
	const after = await own(change(inner, MODEL, "m_LocalPosition.y", 0.5))
	expect(after.max[1]! - before.max[1]!).toBeCloseTo(50)
	expect(after.min).toEqual(before.min)
	expect((await own(change(outer, MODEL, "m_LocalPosition.y", 0.5))).max).toEqual(before.max)

	const source = { [PREFAB]: yaml(instance(500, MODEL, "")) }
	const still = await load(source)
	const held = await load({
		[PREFAB]: yaml(spot(100, "素体", 0) + spot(200, "手", 101, [0, 0.5, 0]) + instance(500, MODEL, "", 201)),
	})
	expect(held.min[1]! - still.min[1]!).toBeCloseTo(50)
	const filter = mixId(unityId("MeshFilter", "//RootNode/root/MeshFilter"), "500")
	const swaps = change(filter, PREFAB, "m_Mesh", "", ref(4300000, SWAP))
	const swapped = await load({ ...source, [OUTER]: yaml(instance(900, PREFAB, swaps)) }, OUTER)
	expect(swapped.scene.stats).toMatchObject([{ triangles: 2, copies: 1 }])
	expect(swapped.scene.unread).toBe(0)
})

it("読めないメッシュへの差し替えは、読み取れない部品として数える", async () => {
	const swap = (to: string) =>
		load({ [PREFAB]: yaml(spot(100, "素体", 0) + renderer(100, mesh) + spot(200, "頭", 101) + renderer(200, to)) })
	expect((await swap(ref(1, "Assets/none.asset"))).look.missing).toBe(1)
	expect((await swap("{fileID: 0}")).look.missing).toBe(0)
	const broken = await load({
		[SWAP]: unityMesh({ compressed: 1 }),
		[PREFAB]: yaml(
			spot(100, "素体", 0) + renderer(100, mesh) + spot(200, "頭", 101) + renderer(200, ref(4300000, SWAP)),
		),
	})
	expect(broken.scene.unread).toBe(1)
})

it("同じモデルを別の位置に置いた場合は、それぞれ表示する", async () => {
	const pair = (height: number, off = 1) =>
		yaml(
			spot(100, "素体", 0) +
				spot(200, "右", 101) +
				spot(300, "左", 101, [0, height, 0]).replace("m_IsActive: 1", `m_IsActive: ${off}`) +
				instance(500, MODEL, "", 201) +
				instance(600, MODEL, "", 301),
		)
	const apart = await load({ [PREFAB]: pair(0.5) })
	const same = await load({ [PREFAB]: pair(0, 0) })
	expect(apart.scene.stats.map((s) => s.copies)).toEqual([1, 1])
	expect(apart.max[1]! - same.max[1]!).toBeCloseTo(50)
	expect(same.scene.stats.map((s) => s.copies)).toEqual([2])
	expect(same.scene.actors.map((a) => a.off)).toEqual([[]])
})

it("別の FBX のメッシュに差し替えた場合も、その形状を表示する", async () => {
	const other = "Assets/A/Other.fbx"
	const filter = unityId("MeshFilter", "//RootNode/root/MeshFilter")
	const { scene } = await load({
		[other]: fbx({ nodes: ["Ball", "Cube"] }).toString(),
		[PREFAB]: yaml(instance(500, MODEL, change(filter, MODEL, "m_Mesh", "", ref(unityId("Mesh", "Ball"), other)))),
	})
	expect(scene.unread).toBe(0)
	expect(scene.stats).toHaveLength(1)
})

it("壊れた Unity のメッシュは、大きな領域を確保する前に止める", () => {
	const open = (from: string, to: string) => () =>
		openModel(new Uint8Array(Buffer.from(unityMesh().replace(from, to))))
	expect(open("m_VertexCount: 4", "m_VertexCount: 4000000000")).toThrow("読み取れません")
	expect(open("stream: 1", "stream: 4000000000")).toThrow("読み取れません")
})

it("親の骨が後に並んでいても、同じ骨格として扱う", () => {
	const names = ["Hips", "UpperLeg.L", "UpperLeg.R", "UpperArm.L", "UpperArm.R"]
	const bones = names.map((name, i) => ({
		name,
		parent: i ? 0 : -1,
		position: [name.endsWith(".L") ? 5 : name.endsWith(".R") ? -5 : 0, 90, 0] as [number, number, number],
	}))
	const root = { name: "", parent: -1, position: [0, 0, 0] as [number, number, number] }
	const last = bones.length
	const reversed = bones.toReversed().map((bone) => ({ ...bone, parent: bone.parent < 0 ? 0 : last }))
	const size = (list: typeof bones) => rigOf([root, ...list])?.joints.size
	expect(size(reversed)).toBe(5)
})

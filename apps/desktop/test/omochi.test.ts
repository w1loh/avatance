import { expect, it } from "vitest"
import { readModelStats } from "../app/utils/mesh"
import { openModel } from "../app/utils/model-file"
import { readPrefabScene } from "../app/utils/prefab"
import type { PrefabLook, PrefabUse } from "../shared/types"
import { omochi } from "./fixtures"

const use = (name: string, change: Partial<PrefabUse> = {}): PrefabUse => ({
	key: "0",
	bones: [],
	node: null,
	base: null,
	moves: {},
	swaps: {},
	mesh: "123",
	path: ["衣装", name],
	off: [],
	enabled: true,
	hidden: [],
	gone: false,
	goneParts: [],
	materials: { 123: [1, 0] },
	weights: { 123: [50] },
	...change,
})
const material = (name: string) => ({
	name,
	color: [1, 1, 1, 1] as [number, number, number, number],
	alpha: false,
	cutoff: 0,
	texture: null,
})
const look = (...uses: PrefabUse[]): PrefabLook => ({
	id: "a",
	materials: [material("赤"), material("青")],
	clips: [],
	joints: [],
	reactions: [],
	grafts: [],
	synced: [],
	dynamic: false,
	missing: 0,
	models: [{ path: "a.omochi", scale: 1, ids: {}, remap: {}, uses }],
})

it(".omochi の形状を、FBX と同じ向きで読む", () => {
	const { model, stats } = readModelStats(omochi())
	expect(stats).toEqual([{ triangles: 3, slots: 2, skinned: true, copies: 1 }])
	expect(Array.from(model.positions, (v) => Math.round(v) + 0)).toEqual([0, 1, 0, 1, 1, 0, 1, 2, 0, 0, 2, 0])
	expect(model.parts.map((p) => [p.name, p.points.length])).toEqual([
		["布", 6],
		["金具", 3],
	])
	expect([...model.parts[1]!.uvs]).toEqual([0, 0, 1, 1, 0, 1])
	const { bones, meshes, unit } = openModel(omochi())
	expect(unit).toBe(100)
	expect(bones.map(({ name, parent }) => [name, parent])).toEqual([
		["Armature", -1],
		["Hips", 0],
		["Head", 1],
	])
	expect(bones[2]!.position.map((v) => Math.round(v) + 0)).toEqual([0, 2, -1])
	expect(meshes[0]!.skin!.joints).toEqual([[2], [2], [2]])
	expect(meshes[0]!.shapes).toEqual([{ name: "大きく", points: Uint32Array.of(3), deltas: Float32Array.of(0, 0, 1) }])
})

it("prefab の部品と .omochi の形状を名前で対応させ、ない部品を数える", () => {
	const file = new Uint8Array(omochi({ names: ["Hat", "Coat", "Unused"] }))
	const uses = [use("Coat", { off: [0] }), use("Hat"), use("Renamed"), use("Removed", { gone: true })]
	const scene = readPrefabScene(look(...uses), [file])
	expect(scene.stats.map((s) => s.copies)).toEqual([1, 1])
	expect(scene.actors.map(({ path, weights }) => [path, weights])).toEqual([
		[["衣装", "Hat"], [50]],
		[["衣装", "Coat"], [50]],
	])
	expect(scene.model.parts.map((p) => p.name)).toEqual(["look:1", "look:0", "look:1", "look:0"])
	expect(scene.unread).toBe(1)
})

it("壊れた .omochi と未対応のバージョンを断る", () => {
	expect(() => openModel(omochi({ version: 2 }))).toThrow("読み取れません")
	expect(() => openModel(omochi().subarray(0, 400))).toThrow("読み取れません")
})

it("親の骨が後に並ぶ .omochi は親から順に読み、循環は断る", () => {
	const { bones, meshes } = openModel(omochi({ parents: [1, null] }))
	expect(bones.map(({ name, parent }) => [name, parent])).toEqual([
		["Armature", -1],
		["Head", 0],
		["Hips", 1],
	])
	expect(meshes[0]!.skin!.joints).toEqual([[1], [1], [1]])
	expect(() => openModel(omochi({ parents: [1, 0] }))).toThrow("読み取れません")
})

import { mkdirSync, utimesSync, writeFileSync } from "node:fs"
import { dirname, join } from "node:path"
import { afterEach, beforeEach, expect, it } from "vitest"
import { openModel } from "../app/utils/model-file"
import { FOV, framing, viewOf } from "../app/utils/orbit-camera"
import { packModel, unpackModel } from "../app/utils/packed-model"
import { coverage } from "../app/utils/portrait"
import { openBuiltin } from "../app/utils/primitives"
import { readWorld } from "../app/utils/world"
import { isBelow } from "../app/utils/world-outlook"
import { Library } from "../server/lib/library"
import { NO_PROGRESS } from "../server/lib/progress"
import { ProjectAvatars } from "../server/lib/projects/avatars"
import { Portraits } from "../server/lib/projects/portraits"
import { ProjectWorlds } from "../server/lib/projects/worlds"
import { BUILTIN, type WorldLook } from "../shared/types"
import { dataUrl, fbx, guidOf, tempDir, webp } from "./fixtures"
import { change, instance, ref, spot, yaml } from "./unity-yaml"

let dir: string
let project: string
let lib: Library
let worlds: ProjectWorlds
beforeEach(() => {
	dir = tempDir()
	project = join(dir, "project")
	lib = new Library(join(dir, "data"))
	worlds = new ProjectWorlds(lib, async (id) => ({ id, path: project }))
})
afterEach(() => lib.close())

const PREFAB = "Assets/VRCWorld.prefab"
const MODEL = "Assets/Rock.fbx"
const MATERIAL = "Assets/Glass.mat"
const descriptor = (id: number, spawn: number) => `--- !u!114 &${id + 4}
MonoBehaviour:
  m_GameObject: {fileID: ${id}}
  m_Enabled: 1
  spawns:
  - {fileID: ${spawn}}
  RespawnHeightY: -100
`
const shaped = (id: number, mesh: string, material = "{fileID: 0}") => `--- !u!33 &${id + 2}
MeshFilter:
  m_GameObject: {fileID: ${id}}
  m_Mesh: ${mesh}
--- !u!23 &${id + 3}
MeshRenderer:
  m_GameObject: {fileID: ${id}}
  m_Enabled: 1
  m_Materials:
  - ${material}
`
const cube = `{fileID: 10202, guid: ${BUILTIN.guid}, type: 0}`

function write(path: string, body: string | Buffer, at = 1000) {
	const file = join(project, path)
	mkdirSync(dirname(file), { recursive: true })
	writeFileSync(file, body)
	writeFileSync(`${file}.meta`, `fileFormatVersion: 2\nguid: ${guidOf(path)}\n`)
	utimesSync(file, at, at)
}
const room = (...parts: string[]) => yaml(`${parts.join("")}${spot(50, "VRCWorld", 0, [0, 0, 2])}${descriptor(50, 51)}`)
const open = (look: WorldLook) =>
	readWorld(
		look,
		look.models.map(({ path }) =>
			path === BUILTIN.path ? openBuiltin() : unpackModel(packModel(openModel(fbx()))),
		),
	)

it("ワールドの設定があるシーンを探し、選んだシーンを覚える", async () => {
	write(PREFAB, yaml(`${spot(100, "VRCWorld", 0)}${descriptor(100, 101)}`))
	write("Assets/Old.unity", room(spot(10, "Box", 0), shaped(10, cube)), 1000)
	write("Assets/New.unity", yaml(instance(5, PREFAB)), 2000)
	write("Assets/Empty.unity", yaml(spot(10, "Box", 0)), 3000)
	expect(await worlds.list("p")).toMatchObject([
		{ key: "Assets/New.unity", name: "New", scene: "Assets/New.unity", world: true, saved: 2_000_000 },
	])
	const scenes = () => worlds.scenes("p")
	expect(await scenes()).toEqual([
		{ scene: "Assets/New.unity", chosen: true },
		{ scene: "Assets/Old.unity", chosen: false },
	])
	await worlds.choose("p", "Assets/Old.unity")
	expect((await scenes()).find((s) => s.chosen)?.scene).toBe("Assets/Old.unity")
	expect(worlds.stored("p").map((a) => a.key)).toEqual(["Assets/Old.unity"])
	for (const scene of ["Assets/Empty.unity", "../Out.unity"]) {
		await expect(worlds.choose("p", scene)).rejects.toThrow("見つかりません")
		await expect(worlds.look("p", scene)).rejects.toThrow("見つかりません")
	}
	await expect(worlds.model("p", "../out.fbx")).rejects.toThrow("見つかりません")
})

it("ワールドの画像を作成待ちに加え、サムネイルに使う", async () => {
	write("Assets/A.unity", room(spot(10, "Box", 0), shaped(10, cube)))
	const [world] = await worlds.list("p")
	const host = { busy: false, present: async () => ["p"], isResting: async () => true, progress: () => NO_PROGRESS }
	const avatars = new ProjectAvatars(lib, async (id) => ({ id, path: project }))
	expect(await new Portraits(avatars, host).offer(true)).toMatchObject({ target: { avatar: world }, left: 1 })
	await avatars.setPicture("p", world!.key, world!.saved, { image: dataUrl(webp("w")), face: null, load: null })
	expect(worlds.stored("p")).toMatchObject([{ fresh: true, load: null }])
	expect(worlds.face("p")).toBe(worlds.stored("p")[0]!.picture)
})

it("置いた位置・大きさ・スポーン地点を反映し、同じ形状をまとめる", async () => {
	write(MODEL, fbx())
	write(
		MATERIAL,
		"Material:\n  m_CustomRenderQueue: 3000\n  m_SavedProperties:\n    m_TexEnvs:\n    - _MainTex:\n        m_Texture: {fileID: 0}\n        m_Scale: {x: 2, y: 3}\n        m_Offset: {x: 0.5, y: 0}\n    m_Colors:\n    - _Color: {r: 1, g: 0, b: 0, a: 0.5}\n",
	)
	write(
		"Assets/A.unity",
		room(
			spot(10, "Near", 0, [3, 1, 4], 2),
			shaped(10, cube, ref(2100000, MATERIAL)),
			spot(20, "Far", 0, [-5, 0.5, 0]),
			shaped(20, cube, ref(2100000, MATERIAL)),
			spot(30, "Hidden", 0, [90, 0, 0]).replace("m_IsActive: 1", "m_IsActive: 0"),
			shaped(30, cube),
			instance(700, MODEL, change(400000, MODEL, "m_LocalPosition.y", 6)),
		),
	)
	const look = await worlds.look("p", "Assets/A.unity")
	expect(look.materials).toMatchObject([{ clear: true, tile: [2, 3, 0.5, 0], color: [1, 0, 0, 0.5] }])
	expect(look.models.map((m) => m.path).sort()).toEqual([MODEL, BUILTIN.path].sort())
	const direct = readWorld(
		look,
		look.models.map(({ path }) => (path === BUILTIN.path ? openBuiltin() : openModel(fbx()))),
	)
	expect(open(look)).toEqual(direct)
	const { draws, geometries, outlook, min, max } = direct
	expect(geometries).toHaveLength(2)
	const cubes = draws.find((draw) => draw.look?.clear)!
	expect(cubes.count).toBe(36)
	expect(cubes.places).toHaveLength(32)
	const near = [0, 16].map((at) => [...cubes.places.subarray(at, at + 16)]).find((place) => place[14]! > 1)!
	expect(near.slice(12, 15).map((v) => Math.round(v * 100) / 100)).toEqual([-3, 1, 4])
	expect(min[0]).toBeCloseTo(-4)
	expect(max[0]).toBeCloseTo(5.5)
	for (const [axis, value] of [0, 1.6, 2].entries()) expect(outlook.eye[axis]).toBeCloseTo(value)
	expect(outlook.ahead[2]).toBeCloseTo(1)
	expect(outlook.roofed).toBe(false)
})

it("天井のある狭い部屋だけ、最初から天井を切る", async () => {
	const walls = (height: number) => [
		spot(10, "Roof", 0, [0, height, 2], 6).replace("y: 6, z: 6}", "y: 0.1, z: 6}"),
		shaped(10, cube),
		spot(20, "Floor", 0, [0, 0, 2], 6).replace("y: 6, z: 6}", "y: 0.1, z: 6}"),
		shaped(20, cube),
	]
	for (const [height, roofed] of [
		[3, true],
		[40, false],
	] as const) {
		write("Assets/A.unity", room(...walls(height)), 1000 + height)
		const { outlook } = open(await worlds.look("p", "Assets/A.unity"))
		expect(outlook.roofed).toBe(roofed)
		expect(outlook.cut).toBeCloseTo(2.3)
	}
})

it("prefab のスポーン地点をシーンで差し替えた場合に従う", async () => {
	write(PREFAB, yaml(`${spot(100, "VRCWorld", 0)}${descriptor(100, 101)}${spot(200, "Spare", 101)}`))
	write(
		"Assets/A.unity",
		yaml(
			`${spot(10, "Box", 0)}${shaped(10, cube)}${spot(30, "Start", 0, [7, 0, 0])}${instance(
				5,
				PREFAB,
				change(104, PREFAB, "'spawns.Array.data[0]'", "", "{fileID: 31}"),
			)}`,
		),
	)
	const { outlook } = open(await worlds.look("p", "Assets/A.unity"))
	expect(outlook.eye[0]).toBeCloseTo(-7)
})

it("2つのプロジェクトを交互に読んでも、一覧を読み直さない", async () => {
	write("Assets/A.unity", room(spot(10, "Box", 0), shaped(10, cube)))
	write(MODEL, fbx())
	let reads = 0
	const shared = new ProjectWorlds(lib, async (id) => {
		reads++
		return { id, path: project }
	})
	const model = (id: string) => shared.model(id, MODEL)
	await Promise.all([model("p"), model("q"), model("p"), model("q")])
	await model("p")
	await model("q")
	expect(reads).toBe(2)
})

it("読み取れない形を数える", async () => {
	write(MODEL, fbx())
	write(
		"Assets/A.unity",
		room(spot(10, "Box", 0), shaped(10, cube), instance(700, MODEL, change(400000, MODEL, "m_LocalPosition.y", 6))),
	)
	const look = await worlds.look("p", "Assets/A.unity")
	const files = look.models.map(({ path }) => (path === BUILTIN.path ? openBuiltin() : null))
	expect(readWorld(look, files).missing).toBe(1)
	expect(open(look).missing).toBe(0)
})

it("何も置いていないワールドは断る", async () => {
	write("Assets/A.unity", room())
	await expect(worlds.look("p", "Assets/A.unity")).rejects.toThrow("モデルが見つかりませんでした")
})

it("視野角を変えても、中心の大きさは変わらない", () => {
	const camera = { yaw: 0, pitch: 0, distance: 3, target: [0, 0, 0] as [number, number, number] }
	const extent = { center: [0, 0, 0] as [number, number, number], radius: 1, corners: [] }
	const height = (y: number, z: number, lens: number, projection: "iso" | "persp" = "persp") => {
		const { view, projection: lensed } = framing(camera, [0, 0, 0], extent, projection, 1, lens)
		const depth = view[10]! * z + view[14]!
		return (lensed[5]! * y) / (projection === "iso" ? 1 : -depth)
	}
	const wide = Math.PI / 3
	expect(height(1, 0, wide)).toBeCloseTo(height(1, 0, FOV))
	expect(height(1, 1, wide)).toBeGreaterThan(height(1, 1, FOV))
	expect(height(1, 1, wide, "iso")).toBeCloseTo(height(1, 1, FOV, "iso"))
})

it("頭上の面と、画像に写った割合を求める", () => {
	expect(isBelow([0.2, 0, 0.2], [0, 3, 0], [1, 3, 0], [0, 3, 1])).toBe(true)
	expect(isBelow([0.9, 0, 0.9], [0, 3, 0], [1, 3, 0], [0, 3, 1])).toBe(false)
	expect(isBelow([0.2, 5, 0.2], [0, 3, 0], [1, 3, 0], [0, 3, 1])).toBe(false)
	expect(coverage(new Uint8ClampedArray([1, 1, 1, 255, 0, 0, 0, 0]))).toBe(0.5)
	const view = viewOf({ yaw: 0, pitch: 0, distance: 3, target: [0, 0, 0] }, [1, 2, 3])
	expect([...view.subarray(12, 15)]).toEqual([-1, -2, -6])
})

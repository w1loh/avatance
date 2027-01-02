import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs"
import { dirname, join } from "node:path"
import { afterEach, beforeEach, expect, it, vi } from "vitest"
import { readModelStats } from "../app/utils/mesh"
import { readPrefabScene } from "../app/utils/prefab"
import { rankOf, totalStats, type ModelStats } from "../app/utils/stats"
import { Library } from "../server/lib/library"
import { declarationOf, mergeParameters, readExpressionParameters } from "../server/lib/parameters"
import { NO_PROGRESS } from "../server/lib/progress"
import { ProjectAvatars } from "../server/lib/projects/avatars"
import { Portraits } from "../server/lib/projects/portraits"
import { prefabLook } from "../server/lib/unity-assets"
import { dataUrl, fbx, figure, guidOf, stream, tempDir, unityPackage, webp } from "./fixtures"

let dir: string
let lib: Library
beforeEach(() => {
	dir = tempDir()
	lib = new Library(join(dir, "data"))
})
afterEach(() => lib.close())

const list = (...rows: [name: string, type: number, synced?: number, bits?: number][]) => `MonoBehaviour:
  parameters:
${rows
	.map(
		([name, type, synced = 1, bits]) =>
			`  - name: ${name}\n    valueType: ${type}\n    saved: 1\n    defaultValue: 0\n    networkSynced: ${synced}\n${bits === undefined ? "" : `    bitWidth: ${bits}\n`}`,
	)
	.join("")}`
const modular = (...rows: [name: string, type: number, extra?: string][]) => `MonoBehaviour:
  m_GameObject: {fileID: 100}
  parameters:
${rows
	.map(([name, type, extra = ""]) => `  - nameOrPrefix: ${name}\n    remapTo: \n    syncType: ${type}\n${extra}`)
	.join("")}`

it("同期パラメーターのビット数を読む", () => {
	expect(
		readExpressionParameters(list(["A", 2], ["B", 0], ["'C: d'", 1, 1, 4], ["D", 2, 0], ["", 2], ["E", 1, 1, 0])),
	).toEqual([
		{ name: "A", own: false, bits: 1 },
		{ name: "B", own: false, bits: 8 },
		{ name: "C: d", own: false, bits: 4 },
		{ name: "E", own: false, bits: 8 },
	])
	expect(
		declarationOf(
			modular(
				["A", 3],
				["B", 1, "    localOnly: 1\n"],
				["C", 2, "    internalParameter: 1\n"],
				["D", 0],
				["E", 1, "    isPrefix: 1\n"],
			),
		),
	).toMatchObject({
		dynamic: false,
		synced: [
			{ name: "A", own: false, bits: 1 },
			{ name: "C", own: true, bits: 8 },
		],
		known: [
			["A", { bool: true }],
			["B", { bool: false }],
			["C", { bool: false }],
		],
	})
	expect(declarationOf("  m_Name: VRCFury\n  class: VRCFury\n")).toMatchObject({ dynamic: true, synced: [] })
	expect(declarationOf("  isSynced: 1\n  automaticValue: 1\n")).toBeNull()
	expect(
		mergeParameters([
			{ name: "A", own: false, bits: 1 },
			{ name: "A", own: false, bits: 8 },
		]),
	).toEqual([{ name: "A", own: false, bits: 8 }])
})

it("合計では、同じ名前のパラメーターを1つに数える", () => {
	const mesh = { triangles: 10, slots: 2, skinned: true, copies: 2 }
	const stats = (own: boolean): ModelStats => ({
		meshes: [mesh, { ...mesh, skinned: false, copies: 1 }],
		synced: [
			{ name: "A", own: false, bits: 1 },
			{ name: "B", own, bits: 8 },
		],
		dynamic: false,
		missing: own ? 2 : 0,
	})
	expect(
		totalStats([
			{ id: "a", stats: stats(true), shown: [false, true] },
			{ id: "b", stats: stats(true) },
		]),
	).toEqual({ triangles: 60, visible: 40, skinned: 4, basic: 2, slots: 12, bits: 17, missing: 4, dynamic: false })
	expect(
		totalStats([
			{ id: "a", stats: stats(false) },
			{ id: "b", stats: stats(false) },
		]).bits,
	).toBe(9)
})

it("項目ごとの基準で判定する", () => {
	const ranks = [32_000, 32_001, 70_000, 70_001].map((n) => rankOf("triangles", "pc", n))
	expect(ranks).toEqual(["Excellent", "Good", "Good", "Very Poor"])
	expect([7500, 15_000, 20_000, 20_001].map((n) => rankOf("triangles", "mobile", n))).toEqual([
		"Excellent",
		"Medium",
		"Poor",
		"Very Poor",
	])
})

it("FBX の三角形とスロットを数える", () => {
	expect(readModelStats(fbx()).stats).toEqual([{ triangles: 12, slots: 2, skinned: false, copies: 1 }])
	expect(readModelStats(figure()).stats[0]).toMatchObject({ skinned: true, copies: 1 })
})

const MODEL = "Assets/A/Body.fbx"
const LIST = "Assets/A/Parameters.asset"
const AVATAR = "Assets/A/A.prefab"
const ref = (id: string | number, path: string) => `{fileID: ${id}, guid: ${guidOf(path)}, type: 3}`
const yaml = (body: string) => `%YAML 1.1\n%TAG !u! tag:unity3d.com,2011:\n${body}`
const instance = (id: number, source: string, changes = "") => `--- !u!1001 &${id}
PrefabInstance:
  m_Modification:
    m_TransformParent: {fileID: 0}
    m_Modifications:
${changes}    m_RemovedComponents: []
  m_SourcePrefab: ${ref(100100000, source)}
`
const change = (target: number | string, source: string, property: string, value: string, to = "{fileID: 0}") =>
	`    - target: ${ref(target, source)}\n      propertyPath: ${property}\n      value: ${value}\n      objectReference: ${to}\n`
const avatar = yaml(`--- !u!1 &100
GameObject:
  m_Name: 素体
  m_TagString: Untagged
  m_IsActive: 1
--- !u!4 &101
Transform:
  m_GameObject: {fileID: 100}
  m_Father: {fileID: 0}
--- !u!114 &102
MonoBehaviour:
  m_GameObject: {fileID: 100}
  ViewPosition: {x: 0, y: 1, z: 0}
  expressionParameters: ${ref(11400000, LIST)}
--- !u!114 &103
${modular(["Hat", 3], ["Size", 2])}${instance(500, MODEL).replace("{fileID: 0}", "{fileID: 101}")}`)
const FILES = {
	[MODEL]: fbx().toString(),
	[LIST]: yaml(`--- !u!114 &11400000\n${list(["Hat", 2], ["Pose", 0])}`),
	[AVATAR]: avatar,
}

it("prefab から、除外される部品を除いて数える", async () => {
	const extra = "Assets/A/Extra.prefab"
	const copies = (tag: string) =>
		yaml(
			instance(600, AVATAR, change(100, AVATAR, "m_TagString", tag)) +
				instance(700, AVATAR, change(100, AVATAR, "m_IsActive", "0")) +
				instance(800, "Assets/Missing.prefab") +
				["Untagged", "EditorOnly"]
					.map(
						(name, i) =>
							`--- !u!1 &9${i}0\nGameObject:\n  m_Name: 図形\n  m_TagString: ${name}\n  m_IsActive: 1\n--- !u!33 &9${i}1\nMeshFilter:\n  m_GameObject: {fileID: 9${i}0}\n  m_Mesh: {fileID: 10202, guid: 0000000000000000e000000000000000, type: 0}\n--- !u!23 &9${i}2\nMeshRenderer:\n  m_GameObject: {fileID: 9${i}0}\n  m_Enabled: 1\n`,
					)
					.join(""),
		)
	const load = async (tag: string) => {
		const pack = await unityPackage({ ...FILES, [extra]: copies(tag) })
		const file = await lib.files.importStream(stream(pack), "A.unitypackage")
		const look = await prefabLook(lib, file, extra, "")
		return { look, stats: readPrefabScene(look, [fbx()]).stats }
	}
	const both = await load("Untagged")
	expect(both.stats).toEqual([{ triangles: 12, slots: 2, skinned: false, copies: 2 }])
	expect(both.look.synced).toEqual([
		{ name: "Hat", own: false, bits: 1 },
		{ name: "Pose", own: false, bits: 8 },
		{ name: "Size", own: false, bits: 8 },
	])
	expect(both.look.missing).toBe(2)
	expect((await load("EditorOnly")).stats[0]!.copies).toBe(1)
})

it("プロジェクトのシーンからアバターを探し、中身を読む", async () => {
	const project = join(dir, "project")
	const write = (path: string, body: string | Buffer) => {
		mkdirSync(dirname(join(project, path)), { recursive: true })
		writeFileSync(join(project, path), body)
		writeFileSync(join(project, `${path}.meta`), `fileFormatVersion: 2\nguid: ${guidOf(path)}\n`)
	}
	for (const [path, body] of Object.entries(FILES)) write(path, body)
	const other = "Assets/Other.asset"
	write(other, yaml(`--- !u!114 &11400000\n${list(["Only", 2])}`))
	write("Assets/secret.txt", "x")
	write(
		"Assets/Main.unity",
		yaml(`--- !u!104 &2
RenderSettings:
  m_Fog: 0
--- !u!1 &10
GameObject:
  m_Name: Camera
  m_IsActive: 1
--- !u!4 &11
Transform:
  m_GameObject: {fileID: 10}
  m_Father: {fileID: 0}
${instance(600, AVATAR, change(100, AVATAR, "m_Name", "予備") + change(100, AVATAR, "m_IsActive", "0"))}${instance(
			700,
			AVATAR,
			change(100, AVATAR, "m_Name", "本番") +
				change(102, AVATAR, "expressionParameters", "", ref(11400000, other)),
		)}--- !u!4 &900 stripped
Transform:
  m_PrefabInstance: {fileID: 700}
${instance(800, MODEL).replace("{fileID: 0}", "{fileID: 900}")}`),
	)
	const loop = ["Assets/L1.prefab", "Assets/L2.prefab"] as const
	write(loop[0], yaml(instance(1, loop[1])))
	write(loop[1], yaml(instance(1, loop[0])))
	write("Assets/Loop.unity", yaml(instance(5, loop[0])))
	const avatars = new ProjectAvatars(lib, async (id) => ({ id, path: project }))
	const found = await avatars.list("p")
	expect(found).toMatchObject([
		{ key: "Assets/Main.unity#700", name: "本番", scene: "Assets/Main.unity", active: true },
		{ key: "Assets/Main.unity#600", name: "予備", scene: "Assets/Main.unity", active: false },
	])
	const [main, spare] = found
	const load = { triangles: 9, visible: 9, skinned: 1, basic: 0, slots: 1, bits: 8, missing: 0, dynamic: false }
	const shot = (name: string) => ({ image: dataUrl(webp(name)), face: null, load })
	const host = { busy: false, present: async () => ["p"], isResting: async () => true, progress: () => NO_PROGRESS }
	const portraits = new Portraits(avatars, host)
	const offers = () => portraits.offer(true)
	expect(await offers()).toMatchObject({ target: { projectId: "p", avatar: { key: main!.key } }, left: 2 })
	expect(await offers()).toMatchObject({ target: { avatar: { key: spare!.key } }, left: 1 })
	expect(await offers()).toEqual({ target: null, left: 0, scan: null })
	portraits.follow(new Map())
	host.busy = true
	expect(await offers()).toEqual({ target: null, left: 0, scan: { done: 0, total: 0, percent: 100 } })
	host.busy = false
	expect(await offers()).toMatchObject({ left: 2 })
	expect(avatars.face("p")).toBeNull()
	await avatars.setPicture("p", main!.key, main!.saved, { ...shot("f"), face: dataUrl(webp("g")) })
	const face = avatars.face("p")!
	expect(readFileSync(lib.thumbnails.path(face))).toEqual(webp("g"))
	expect(avatars.stored("p")[0]).toMatchObject({ load, fresh: true })
	portraits.follow(new Map())
	expect(await offers()).toMatchObject({ target: { avatar: { key: spare!.key } }, left: 1 })
	await avatars.setPicture("p", main!.key, main!.saved, shot("a"))
	expect(existsSync(lib.thumbnails.path(face))).toBe(false)
	expect(avatars.face("p")).toBe(avatars.stored("p")[0]!.picture)
	await avatars.setPicture("p", spare!.key, spare!.saved - 1, shot("b"))
	const kept = await avatars.list("p")
	expect(kept.map((a) => [!!a.picture, a.fresh])).toEqual([
		[true, true],
		[true, false],
	])
	await avatars.setPicture("p", spare!.key, spare!.saved, shot("c"))
	expect(existsSync(lib.thumbnails.path(kept[1]!.picture!))).toBe(false)
	lib.run("UPDATE project_avatars SET drawn_by = '0.0.1' WHERE key = ?", main!.key)
	const redrawn = async () => (await avatars.list("p")).map((a) => [!!a.picture, a.fresh])
	expect(await redrawn()).toEqual([
		[true, false],
		[true, true],
	])
	await avatars.setPicture("p", main!.key, main!.saved, shot("e"))
	expect(await redrawn()).toEqual([
		[true, true],
		[true, true],
	])
	await expect(avatars.setPicture("p", "none", 0, shot("d"))).rejects.toThrow("見つかりません")
	const look = await avatars.look("p", found[0]!.key)
	expect(look.models.map((m) => m.path)).toEqual([MODEL])
	expect(readPrefabScene(look, [fbx()]).stats[0]).toMatchObject({ copies: 2 })
	expect(look.synced.map((p) => p.name)).toEqual(["Only", "Hat", "Size"])
	expect((await avatars.look("p", found[1]!.key)).synced.map((p) => p.name)).toEqual(["Hat", "Pose", "Size"])
	expect(readFileSync(await avatars.model("p", MODEL))).toEqual(fbx())
	await expect(avatars.model("p", "Assets/secret.txt")).rejects.toThrow("見つかりません")
	await expect(avatars.model("p", "../outside.fbx")).rejects.toThrow("見つかりません")
	await expect(avatars.look("p", "Assets/Main.unity#1")).rejects.toThrow("見つかりません")
	rmSync(join(project, "Assets/Main.unity"))
	rmSync(join(project, "Assets/Main.unity.meta"))
	expect(await avatars.list("p")).toEqual([])
	await vi.waitFor(() => expect(existsSync(lib.thumbnails.path(kept[0]!.picture!))).toBe(false))
})

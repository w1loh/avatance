import { rmSync } from "node:fs"
import { expect, it } from "vitest"
import { MOTIONS } from "../app/utils/motions"
import { loadBuiltin } from "../app/utils/recording"
import { clipsOf } from "../server/lib/controller"
import { Library } from "../server/lib/library"
import { controllerMotions, modelFile } from "../server/lib/unity-assets"
import { guidOf, stream, tempDir, unityPackage } from "./fixtures"

const ref = (path: string) => `{fileID: 7400000, guid: ${guidOf(path)}, type: 2}`
const clip = (attribute: string) =>
	`%YAML 1.1\n--- !u!74 &7400000\nAnimationClip:\n  m_FloatCurves:\n  - serializedVersion: 2\n    attribute: ${attribute}\n    path: \n    classID: 95\n`
const state = (id: number, name: string, motion: string) =>
	`--- !u!1102 &${id}\nAnimatorState:\n  m_Name: ${name}\n  m_Motion: ${motion}\n`
const DANCE = "Assets/Dance/dance.anim"
const controller = [
	"%YAML 1.1\n",
	state(1, "Dance", ref(DANCE)),
	state(2, "Face", ref("Assets/Dance/smile.anim")),
	state(3, "Idle", ref("Packages/sdk/proxy_idle.anim")),
	state(4, "Move", "{fileID: -50}"),
	state(5, "None", "{fileID: 0}"),
	"--- !u!206 &-50\nBlendTree:\n  m_Name: Blend\n  m_Childs:\n",
	`  - serializedVersion: 2\n    m_Motion: ${ref("Assets/Dance/walk.anim")}\n    m_Threshold: 0\n`,
	"  - serializedVersion: 2\n    m_Motion: {fileID: -50}\n    m_Threshold: 1\n",
].join("")

it("コントローラーから体の動きだけを取り出す", async () => {
	const lib = new Library(tempDir())
	try {
		const data = await unityPackage({
			"Assets/Dance/play.controller": controller,
			[DANCE]: clip("RootT.x"),
			"Assets/Dance/walk.anim": clip("Left Arm Down-Up"),
			"Assets/Dance/smile.anim": clip("blendShape.smile"),
		})
		const { hash } = await lib.files.importStream(stream(data), "dance.unitypackage")
		const file = lib.files.get(hash)
		expect(await controllerMotions(lib, file, "Assets/Dance/play.controller", "")).toEqual({
			clips: [
				{ state: "Dance", path: DANCE },
				{ state: "Move", path: "Assets/Dance/walk.anim" },
			],
			others: 1,
			missing: 1,
		})
		await expect(modelFile(lib, file, DANCE, "")).resolves.toBeTruthy()
		await expect(modelFile(lib, file, "Assets/Dance/play.controller", "")).rejects.toThrow("対応していない")
		await expect(controllerMotions(lib, file, DANCE, "")).rejects.toThrow("対応していない")
	} finally {
		lib.close()
		rmSync(lib.dataDir, { recursive: true, force: true })
	}
})

it("互いを参照するブレンドツリーを一度だけたどる", () => {
	const child = "  - serializedVersion: 2\n    m_Motion: {fileID: 5}\n".repeat(50)
	const tree = `--- !u!206 &5\nBlendTree:\n  m_Childs:\n${child}    m_Motion: ${ref(DANCE)}\n`
	expect(clipsOf(state(1, "Loop", "{fileID: 5}") + tree)).toEqual([{ state: "Loop", guid: guidOf(DANCE) }])
})

it("最初から入っている動きを、それぞれの記録から読み込む", async () => {
	for (const { id, still } of MOTIONS) {
		const recording = await loadBuiltin(id)
		const { frames } = recording.takes.get(id)!
		expect(still ? frames === 2 : frames > 20, id).toBe(true)
		expect(recording.roles).toContain("hips")
	}
})

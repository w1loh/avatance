import { expect, it } from "vitest"
import { openFbx } from "../app/utils/fbx"
import { rigOf } from "../app/utils/humanoid"
import type { Mat, Vec } from "../app/utils/matrix"
import { MOTION_FILES } from "../app/utils/motion/files"
import { bodyOf } from "../app/utils/motion/muscles"
import { readMotions } from "../app/utils/motion/read"
import { poseAt } from "../app/utils/pose"
import { rotate, turnOf, type Quat } from "../app/utils/quaternion"
import { readRecording, snapshot } from "../app/utils/recording"
import { figure } from "./fixtures"
import poses from "./humanoid.json"

const bytes = (text: string) => new TextEncoder().encode(text)
const mirror = ([x, y, z, w]: number[]): Quat => [x!, -y!, -z!, w!]
const degrees = (a: Quat, b: Quat) =>
	(2 * Math.acos(Math.min(1, Math.abs(a.reduce((sum, v, i) => sum + v * b[i]!, 0)))) * 180) / Math.PI
const only = (file: string, data: Uint8Array) => {
	const [motion, ...rest] = readMotions(file, data)
	expect(rest).toEqual([])
	return motion!
}
const turnsAt = ({ recording }: ReturnType<typeof only>, time: number) =>
	snapshot(recording, recording.takes.get("file")!, time)
const aimOf = (turns: Map<string, Mat>, role: string, v: Vec) =>
	rotate(turnOf(turns.get(role)!), v).map((n) => Math.round(n * 100) / 100 + 0)

it("筋肉の値を、Unity と同じ姿勢に変換する", () => {
	for (const { muscles, place, turn, hips, bones } of poses) {
		const values = new Map(Object.entries(muscles))
		const root = { place: [-place[0]!, place[1]!, place[2]!] as Vec, turn: mirror(turn) }
		const body = bodyOf((name) => values.get(name) ?? 0, root)
		for (const [role, expected] of Object.entries(bones))
			expect(degrees(body.turns.get(role as "hips")!, mirror(expected!)), role).toBeLessThan(1)
		expect(body.hips[0]).toBeCloseTo(-hips[0]!, 1)
		expect(body.hips[1] + 0.9).toBeCloseTo(hips[1]!, 1)
		expect(body.hips[2]).toBeCloseTo(hips[2]!, 1)
	}
})

const curve = (attribute: string, keys: [number, number][]) => `  - serializedVersion: 2
    curve:
      serializedVersion: 2
      m_Curve:
${keys.map(([t, v]) => `      - serializedVersion: 3\n        time: ${t}\n        value: ${v}\n        inSlope: 0\n        outSlope: 0\n        tangentMode: 136\n`).join("")}      m_PreInfinity: 2
    attribute: ${attribute}
    path: 
    classID: 95
    script: {fileID: 0}
`
const anim = (curves: string) => `%YAML 1.1
--- !u!74 &7400000
AnimationClip:
  m_FloatCurves:
${curves}  m_PPtrCurves: []
  m_AnimationClipSettings:
    m_StartTime: 0
    m_StopTime: 2
    m_KeepOriginalOrientation: 0
`
const REST = Object.entries(poses[0]!.muscles)
	.map(([name, value]) => curve(name, [[0, value]]))
	.join("")

it("人型の .anim を読む", () => {
	const turned = curve("RootQ.y", [[0, 1]]) + curve("RootQ.w", [[0, 0]])
	const moved = curve("Head Turn Left-Right", [
		[0, 0],
		[1, 1],
		[2, 0],
	])
	const motion = only("手を振る.anim", bytes(anim(REST + turned + moved)))
	expect([motion.label, motion.still, motion.recording.takes.get("file")!.length]).toEqual(["手を振る", false, 2])
	const start = turnsAt(motion, 0).turns
	for (const role of start.keys()) expect(degrees(turnOf(start.get(role)!), [0, 0, 0, 1]), role).toBeLessThan(1)
	expect(degrees(turnOf(turnsAt(motion, 1).turns.get("head")!), [0, 0, 0, 1])).toBeCloseTo(40, 0)
	expect(only("座る.anim", bytes(anim(REST).replace("m_StopTime: 2", "m_StopTime: 0"))).still).toBe(true)
	expect(() => readMotions("a.anim", bytes(anim(curve("blendShape.A", [[0, 1]]))))).toThrow("人型")
})

const SIDES = [
	["Left", 1],
	["Right", -1],
] as const
const ROWS: [string, string, Vec][] = [
	["Hips", "", [0, 90, 0]],
	["Spine", "Hips", [0, 10, 0]],
	["Neck", "Spine", [0, 35, 0]],
	["Head", "Neck", [0, 8, 0]],
	...SIDES.flatMap(([side, x]): [string, string, Vec][] => [
		[`${side}Arm`, "Spine", [x * 13, 30, 0]],
		[`${side}ForeArm`, `${side}Arm`, [x * 24, 0, 0]],
		[`${side}Hand`, `${side}ForeArm`, [x * 23, 0, 0]],
		[`${side}UpLeg`, "Hips", [x * 8, -5, 0]],
		[`${side}Leg`, `${side}UpLeg`, [0, -38, 0]],
		[`${side}Foot`, `${side}Leg`, [0, -39, 0]],
	]),
]

const bvh = (turned = (v: Vec): Vec => v) => {
	const names: string[] = []
	const joint = ([name, , offset]: (typeof ROWS)[number], word: string): string => {
		names.push(name)
		const root = word === "ROOT" ? "6 Xposition Yposition Zposition" : "3"
		const inner = ROWS.filter((row) => row[1] === name).map((row) => joint(row, "JOINT"))
		return `${word} ${name}\n{\nOFFSET ${turned(offset).join(" ")}\nCHANNELS ${root} Zrotation Xrotation Yrotation\n${inner.join("") || "End Site\n{\nOFFSET 0 1 0\n}\n"}}\n`
	}
	const tree = joint(ROWS[0]!, "ROOT")
	const frame = (angle: number, step: number) =>
		[0, 90, step, ...names.flatMap((name) => [name === "LeftArm" ? angle : 0, 0, 0])].join(" ")
	return `HIERARCHY\n${tree}MOTION\nFrames: 3\nFrame Time: 0.5\n${frame(0, 0)}\n${frame(-45, 30)}\n${frame(-90, 60)}\n`
}

it("BVH を読み、移動の積み重ねを取り除く", () => {
	const motion = only("walk.bvh", bytes(bvh()))
	const { turns, hips } = turnsAt(motion, 0.9999)
	expect(aimOf(turns, "upperArmL", [1, 0, 0])).toEqual([0, -1, 0])
	expect(aimOf(turns, "lowerArmL", [1, 0, 0])).toEqual([0, -1, 0])
	expect(aimOf(turns, "upperArmR", [-1, 0, 0])).toEqual([-1, 0, 0])
	expect(hips.every((v) => Math.abs(v) < 0.01)).toBe(true)
	const back = only("back.bvh", bytes(bvh(([x, y, z]) => [-x, y, -z])))
	expect(back.recording.limbs.upperArmL!.map(Math.round)).toEqual([1, 0, 0])
	expect(() => readMotions("a.bvh", bytes("HIERARCHY ROOT a { OFFSET 0 0 0 CHANNELS 3 a b c }"))).toThrow("BVH")
})

function glb(human: boolean) {
	const nodes = ROWS.map(([name, , offset]) => ({
		name: human ? `n${ROWS.findIndex((row) => row[0] === name)}` : name,
		translation: offset.map((v) => v / 100),
		children: ROWS.flatMap((row, i) => (row[1] === name ? [i] : [])),
	}))
	const arm = ROWS.findIndex(([name]) => name === "LeftArm")
	const half = Math.SQRT1_2
	const body = Buffer.from(new Float32Array([0, 1, 0, 0, 0, 1, 0, 0, -half, half]).buffer)
	const names: Record<string, string> = { Hips: "hips", Spine: "spine", Neck: "neck", Head: "head" }
	for (const [side] of SIDES)
		for (const [from, to] of [
			["Arm", "UpperArm"],
			["ForeArm", "LowerArm"],
			["Hand", "Hand"],
			["UpLeg", "UpperLeg"],
			["Leg", "LowerLeg"],
			["Foot", "Foot"],
		])
			names[side + from] = side.toLowerCase() + to
	const humanBones = Object.fromEntries(ROWS.map(([name], node) => [names[name], { node }]))
	const json = {
		nodes,
		animations: [
			{
				name: "Take",
				channels: [{ sampler: 0, target: { node: arm, path: "rotation" } }],
				samplers: [{ input: 0, output: 1 }],
			},
		],
		accessors: [
			{ bufferView: 0, componentType: 5126, count: 2, type: "SCALAR" },
			{ bufferView: 0, byteOffset: 8, componentType: 5126, count: 2, type: "VEC4" },
		],
		bufferViews: [{}],
		...(human ? { extensions: { VRMC_vrm_animation: { humanoid: { humanBones } } } } : {}),
	}
	const text = Buffer.from(JSON.stringify(json).padEnd(Math.ceil(JSON.stringify(json).length / 4) * 4))
	const head = Buffer.alloc(20)
	head.writeUInt32LE(0x46546c67, 0)
	head.writeUInt32LE(text.length, 12)
	return new Uint8Array(Buffer.concat([head, text, Buffer.alloc(8), body]))
}

it("VRMA と GLB を読む", () => {
	for (const [file, human] of [
		["a.vrma", true],
		["a.GLB", false],
	] as const) {
		const { turns } = turnsAt(only(file, glb(human)), 0.9999)
		expect(aimOf(turns, "handL", [1, 0, 0])).toEqual([0, -1, 0])
		expect(aimOf(turns, "upperArmR", [-1, 0, 0])).toEqual([-1, 0, 0])
	}
	expect(() => readMotions("a.glb", bytes("x".repeat(40)))).toThrow("GLB")
})

const fbx = (rest: number, bound: boolean) => {
	const id = (i: number) => i + 100
	const models = ROWS.map(
		([name, , offset], i) =>
			`Model: ${id(i)}, "Model::mixamorig:${name}", "LimbNode" {\nProperties70: {\nP: "Lcl Translation", "", "", "A",${offset.join(",")}\nP: "Lcl Rotation", "", "", "A",0,0,${name === "LeftArm" ? rest : 0}\n}\n}\n`,
	)
	const placed = new Map<string, Vec>()
	for (const [name, parent, offset] of ROWS)
		placed.set(name, offset.map((v, k) => v + (placed.get(parent)?.[k] ?? 0)) as Vec)
	const pose = `Pose: 900, "Pose::", "BindPose" {\n${ROWS.map(([name], i) => `PoseNode: {\nNode: ${id(i)}\nMatrix: *16 {\na: 1,0,0,0,0,1,0,0,0,0,1,0,${placed.get(name)!.join(",")},1\n}\n}\n`).join("")}}\n`
	const line = (i: number, to: number) =>
		`AnimationCurve: ${i}, "AnimCurve::", "" {\nKeyTime: *2 {\na: 0,46186158000\n}\nKeyValueFloat: *2 {\na: 0,${to}\n}\n}\n`
	const arm = id(ROWS.findIndex(([name]) => name === "LeftArm"))
	return bytes(`; FBX 7.4.0 project file
Objects: {
${models.join("")}${bound ? pose : ""}AnimationStack: 500, "AnimStack::Wave", "" {
}
AnimationLayer: 501, "AnimLayer::Base", "" {
}
AnimationCurveNode: 502, "AnimCurveNode::R", "" {
}
${line(503, 0)}${line(504, 0)}${line(505, -90)}}
Connections: {
${ROWS.map(([, parent], i) => `C: "OO",${id(i)},${parent ? id(ROWS.findIndex(([name]) => name === parent)) : 0}\n`).join("")}C: "OO",501,500
C: "OO",502,501
C: "OP",502,${arm}, "Lcl Rotation"
C: "OP",503,502, "d|X"
C: "OP",504,502, "d|Y"
C: "OP",505,502, "d|Z"
}
`)
}

it("FBX の動きを読む", () => {
	for (const data of [fbx(0, false), fbx(-60, true)]) {
		const motion = only("wave.fbx", data)
		expect(motion.label).toBe("wave")
		const { turns } = turnsAt(motion, 0.9999)
		expect(aimOf(turns, "upperArmL", [1, 0, 0])).toEqual([0, -1, 0])
		expect(aimOf(turns, "upperLegR", [0, -1, 0])).toEqual([0, -1, 0])
	}
	expect(() => readMotions("a.fbx", new Uint8Array(figure()))).toThrow("動きが入っていません")
})

it("読み込んだ動きは、ほかの動きの体格合わせに影響しない", () => {
	const rig = rigOf(openFbx(figure()).bones)!
	const take = (limb: number[]) =>
		readRecording({
			roles: ["upperArmL"],
			limbs: { upperArmL: limb },
			clips: {
				a: {
					length: 1,
					frames: 2,
					data: btoa(
						String.fromCharCode(
							...new Uint8Array(
								Int16Array.from({ length: 14 }, (_, i) => (i % 7 === 6 ? 32767 : 0)).buffer,
							),
						),
					),
				},
			},
		})
	const poseOf = (limb: number[]) => poseAt(rig, { id: "a", label: "" }, take(limb), 0)!.get("upperArmL")
	expect(poseOf([1, 0, 0])).not.toEqual(poseOf([0, -1, 0]))
})

it("対応していない形式を断る", () => {
	expect(MOTION_FILES).toEqual([".anim", ".bvh", ".fbx", ".glb", ".vrma"])
	expect(() => readMotions("a.vmd", new Uint8Array())).toThrow(".anim")
})

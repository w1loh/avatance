import type { FbxBone } from "../fbx"
import { rigOf, SIDES, type Role } from "../humanoid"
import type { Mat, Vec } from "../matrix"
import { legOf } from "../pose"
import { inverse, rotate, times, turnOf, unit, type Quat } from "../quaternion"
import { UNIT, type Recording } from "../recording"

export interface Performance {
	length: number
	joints: Map<Role, Vec>
	left: Vec
	at: (time: number) => { hips: Vec; turns: Map<Role, Quat> }
}

export interface Skeleton {
	bones: FbxBone[]
	rest: (bone: number) => Mat
	length: number
	at: (time: number) => (bone: number) => Mat
}

export const TAKE = "file"
const FPS = 30
const MAX_SECONDS = 600
const LIMBS = SIDES.flatMap((side): [Role, Role][] => [
	[`upperArm${side}`, `lowerArm${side}`],
	[`lowerArm${side}`, `hand${side}`],
	[`upperLeg${side}`, `lowerLeg${side}`],
	[`lowerLeg${side}`, `foot${side}`],
])

const minus = (a: Vec, b: Vec): Vec => [a[0] - b[0], a[1] - b[1], a[2] - b[2]]
const placeOf = (m: Mat): Vec => [m[12]!, m[13]!, m[14]!]

export function perform({ bones, rest, length, at }: Skeleton): Performance {
	const above: FbxBone = { name: "", parent: -1, position: [0, 0, 0] }
	const rig = rigOf([above, ...bones.map((bone) => ({ ...bone, parent: bone.parent + 1 }))])
	if (!rig) throw new Error("人型の骨が見つかりません。")
	const { joints, left } = rig
	const roles = rig.roles.slice(1)
	const found = new Map<Role, number>()
	bones.forEach(({ position }, i) => {
		const role = roles[i]
		if (role && !found.has(role) && joints.get(role) === position) found.set(role, i)
	})
	const hips = found.get("hips")
	if (hips === undefined) throw new Error("腰の骨が見つかりません。")
	const top = bones.findLastIndex(({ position }, i) => roles[i] === "spine" && joints.get("spine") !== position)
	if (!found.has("chest") && top >= 0) found.set("chest", top)
	const undo = new Map([...found].map(([role, bone]) => [role, inverse(turnOf(rest(bone)))]))
	const start = placeOf(rest(hips))
	return {
		length,
		joints,
		left,
		at(time) {
			const world = at(time)
			return {
				hips: minus(placeOf(world(hips)), start),
				turns: new Map([...found].map(([role, bone]) => [role, times(turnOf(world(bone)), undo.get(role)!)])),
			}
		},
	}
}

export function record({ length, joints, left, at }: Performance): Recording {
	const seconds = Math.min(length, MAX_SECONDS)
	const frames = Math.max(Math.round(seconds * FPS) + 1, 2)
	const facing = turnOf(new Float64Array([left[0], 0, left[2], 0, 0, 1, 0, 0, -left[2], 0, left[0], 0, 0, 0, 0, 1]))
	const back = inverse(facing)
	const leg = legOf(joints) || 1
	const sample = (i: number) => {
		const { hips, turns } = at((i / (frames - 1)) * seconds)
		return { hips: rotate(back, hips), turns }
	}
	const [first, last] = [sample(0), sample(frames - 1)]
	const roles = [...first.turns.keys()]
	const width = 3 + roles.length * 4
	const values = new Int16Array(frames * width)
	for (let i = 0; i < frames; i++) {
		const { hips, turns } = i === 0 ? first : sample(i)
		const share = i / (frames - 1)
		const drift = (axis: 0 | 2) => first.hips[axis] + (last.hips[axis] - first.hips[axis]) * share
		const moved = [hips[0] - drift(0), hips[1], hips[2] - drift(2)].map((v) =>
			Math.max(-32767, Math.min(32767, (v / leg) * UNIT)),
		)
		const turned = roles.flatMap((role) => times(times(back, turns.get(role)!), facing).map((v) => v * 32767))
		values.set([...moved, ...turned].map(Math.round), i * width)
	}
	const limbs: Recording["limbs"] = {}
	for (const [from, to] of LIMBS) {
		const [a, b] = [joints.get(from), joints.get(to)]
		if (a && b) limbs[from] = rotate(back, unit(minus(b, a)))
	}
	return { roles, limbs, takes: new Map([[TAKE, { length: Math.max(seconds, 1 / FPS), frames, values }]]) }
}

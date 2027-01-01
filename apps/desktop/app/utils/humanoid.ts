import { chain, identity, invert, translation, type Mat, type Vec } from "./matrix"
import type { Bone, Snap } from "./model-file"

export const SIDES = ["L", "R"] as const
export type Side = (typeof SIDES)[number]
export type Trunk = "hips" | "spine" | "chest" | "neck" | "head"
export type Limb = "shoulder" | "upperArm" | "lowerArm" | "hand" | "upperLeg" | "lowerLeg" | "foot"
export type Role = Trunk | `${Limb}${Side}`

const TRUNK: Record<string, Trunk> = {
	hip: "hips",
	hips: "hips",
	pelvis: "hips",
	spine: "spine",
	chest: "chest",
	neck: "neck",
	head: "head",
}
const LIMBS: Record<string, Limb> = {
	shoulder: "shoulder",
	clavicle: "shoulder",
	collarbone: "shoulder",
	upperarm: "upperArm",
	arm: "upperArm",
	lowerarm: "lowerArm",
	forearm: "lowerArm",
	elbow: "lowerArm",
	hand: "hand",
	wrist: "hand",
	upperleg: "upperLeg",
	upleg: "upperLeg",
	thigh: "upperLeg",
	leg: "upperLeg",
	lowerleg: "lowerLeg",
	calf: "lowerLeg",
	shin: "lowerLeg",
	knee: "lowerLeg",
	foot: "foot",
	ankle: "foot",
}
const SIDE: Record<string, Side> = { l: "L", left: "L", r: "R", right: "R" }

function roleOf(name: string, upLeg: boolean): Role | undefined {
	const words = name
		.replace(/^.*:/, "")
		.replace(/^(J_Bip_[CLR]_|Bip\d+)/, (prefix) => (/_[LR]_$/.test(prefix) ? `${prefix.at(-2)}_` : ""))
		.replace(/([a-z])([A-Z])/g, "$1 $2")
		.toLowerCase()
		.split(/[^a-z]+/)
		.filter(Boolean)
	const sides = words.flatMap((word) => SIDE[word] ?? [])
	const rest = words.filter((word) => !(word in SIDE)).join("")
	if (!sides.length) return TRUNK[rest]
	const limb = upLeg && rest === "leg" ? "lowerLeg" : LIMBS[rest]
	return limb && sides.length === 1 ? `${limb}${sides[0]!}` : undefined
}

export interface Rig {
	bones: Bone[]
	roles: (Role | undefined)[]
	joints: Map<Role, Vec>
	seats: Map<Role, number>
	snaps: Map<number, Mat>
	left: Vec
}

function rolesOf(bones: Bone[]) {
	const upLeg = bones.some(({ name }) => /up_?leg/i.test(name))
	return bones.map(({ name }) => roleOf(name, upLeg))
}

export const hasRole = (name: string) => !!roleOf(name, false)

const placeOf = (m: Mat) => [m[12], m[13], m[14]] as Vec
function turnIn(m: Mat): Mat {
	const out = identity()
	for (const at of [0, 4, 8]) {
		const size = Math.hypot(m[at]!, m[at + 1]!, m[at + 2]!) || 1
		for (let k = at; k < at + 3; k++) out[k] = m[k]! / size
	}
	return out
}

function snapTo(target: Mat, { from, position, rotation }: Snap): Mat {
	const start = placeOf(from)
	const back = rotation && invert(turnIn(from))
	return chain(
		translation(position ? placeOf(target) : start),
		back ? chain(turnIn(target), back) : identity(),
		translation(start, -1),
	)
}

export function follow(rig: Rig, bones: Bone[]): Rig {
	const roles = rolesOf(bones)
	const snaps = new Map<number, Mat>()
	for (const [i, { snap }] of bones.entries()) {
		if (!snap) continue
		const target =
			(snap.to && rig.bones.find(({ name }) => name === snap.to)) || rig.bones[rig.seats.get(roles[i]!) ?? -1]
		if (target?.world) snaps.set(i, snapTo(target.world, snap))
	}
	return { ...rig, bones, roles, snaps }
}

export function rigOf(bones: Bone[]): Rig | null {
	const roles = rolesOf(bones)
	const groups = new Map<number, Map<Role, number>>()
	const topOf = (bone: number) => {
		let at = bone
		for (let steps = 0; bones[at]!.parent > 0 && steps < bones.length; steps++) at = bones[at]!.parent
		return at
	}
	bones.forEach((_, i) => {
		const role = roles[i]
		if (!role) return
		const top = topOf(i)
		const group = groups.get(top) ?? new Map<Role, number>()
		groups.set(top, group)
		if (!group.has(role)) group.set(role, i)
	})
	const seats = [...groups.values()].sort((a, b) => b.size - a.size)[0]
	if (!seats) return null
	const joints = new Map([...seats].map(([role, i]) => [role, bones[i]!.position]))
	for (const limb of ["upperLeg", "upperArm"] as const) {
		const [l, r] = [joints.get(`${limb}L`), joints.get(`${limb}R`)]
		if (!l || !r) continue
		const [x, z] = [l[0] - r[0], l[2] - r[2]]
		const length = Math.hypot(x, z)
		if (length > 0) return { bones, roles, joints, seats, snaps: new Map(), left: [x / length, 0, z / length] }
	}
	return null
}

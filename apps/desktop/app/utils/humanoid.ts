import type { Vec } from "./matrix"
import type { Bone } from "./model-file"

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
	left: Vec
}

function rolesOf(bones: Bone[]) {
	const upLeg = bones.some(({ name }) => /up_?leg/i.test(name))
	return bones.map(({ name }) => roleOf(name, upLeg))
}

export const follow = ({ joints, left }: Rig, bones: Bone[]): Rig => ({ bones, roles: rolesOf(bones), joints, left })

export function rigOf(bones: Bone[]): Rig | null {
	const roles = rolesOf(bones)
	const groups = new Map<number, Map<Role, Vec>>()
	const topOf = (bone: number) => {
		let at = bone
		for (let steps = 0; bones[at]!.parent > 0 && steps < bones.length; steps++) at = bones[at]!.parent
		return at
	}
	bones.forEach(({ position }, i) => {
		const role = roles[i]
		if (!role) return
		const top = topOf(i)
		const group = groups.get(top) ?? new Map<Role, Vec>()
		groups.set(top, group)
		if (!group.has(role)) group.set(role, position)
	})
	const joints = [...groups.values()].sort((a, b) => b.size - a.size)[0]
	if (!joints) return null
	for (const limb of ["upperLeg", "upperArm"] as const) {
		const [l, r] = [joints.get(`${limb}L`), joints.get(`${limb}R`)]
		if (!l || !r) continue
		const [x, z] = [l[0] - r[0], l[2] - r[2]]
		const length = Math.hypot(x, z)
		if (length > 0) return { bones, roles, joints, left: [x / length, 0, z / length] }
	}
	return null
}

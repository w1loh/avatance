import { SIDES, type Limb, type Role, type Trunk } from "../humanoid"
import type { Vec } from "../matrix"
import { axisTurn, fromAxes, inverse, rotate, STILL, times, unit, type Quat } from "../quaternion"

type Limit = [name: string, min: number, max: number]
interface Bone {
	parent: Role | null
	place: Vec
	weight: number
	before: Quat
	after: Quat
	limits: [twist: Limit[], y: Limit[], z: Limit[]]
	shared?: boolean
}

const TRUNK_TURN: Quat = [-0.5, -0.5, 0.5, 0.5]
const LEG_TURN: Quat = [-0.5, 0.5, -0.5, 0.5]
const ARM_TURN: Quat = [0, 0, 1, 0]
const both = (name: string, limit: number): Limit => [name, -limit, limit]
const trunk = (parent: Trunk, y: number, weight: number, limits: Bone["limits"]): Bone => ({
	parent,
	place: [0, y, 0],
	weight,
	before: TRUNK_TURN,
	after: TRUNK_TURN,
	limits,
})

const TRUNK: [Trunk, Bone][] = [
	["hips", { ...trunk("hips", 0, -0.0218, [[], [], []]), parent: null }],
	[
		"spine",
		trunk("hips", 0.1, 0.0692, [
			[both("Spine Twist Left-Right", 40)],
			[both("Spine Left-Right", 40)],
			[both("Spine Front-Back", 40)],
		]),
	],
	[
		"chest",
		trunk("spine", 0.12, 0.0974, [
			[both("Chest Twist Left-Right", 40), both("UpperChest Twist Left-Right", 20)],
			[both("Chest Left-Right", 40), both("UpperChest Left-Right", 20)],
			[both("Chest Front-Back", 40), both("UpperChest Front-Back", 20)],
		]),
	],
	[
		"neck",
		trunk("chest", 0.23, 0.1321, [
			[both("Neck Turn Left-Right", 40)],
			[both("Neck Tilt Left-Right", 40)],
			[both("Neck Nod Down-Up", 40)],
		]),
	],
	[
		"head",
		trunk("neck", 0.08, 0.0504, [
			[both("Head Turn Left-Right", 40)],
			[both("Head Tilt Left-Right", 40)],
			[both("Head Nod Down-Up", 40)],
		]),
	],
]
const LIMBS: [Limb, Omit<Bone, "parent"> & { parent: Limb | Trunk }][] = [
	[
		"shoulder",
		{
			parent: "chest",
			place: [0.03, 0.18, 0],
			weight: 0.0511,
			before: ARM_TURN,
			after: ARM_TURN,
			limits: [[], [both("Shoulder Front-Back", 15)], [["Shoulder Down-Up", 15, -30]]],
		},
	],
	[
		"upperArm",
		{
			parent: "shoulder",
			place: [0.1, 0, 0],
			weight: 0.0138,
			before: [0.244210243, 0, 0.911232233, -0.331688523],
			after: ARM_TURN,
			limits: [[both("Arm Twist In-Out", 90)], [both("Arm Front-Back", 100)], [["Arm Down-Up", 60, -100]]],
			shared: true,
		},
	],
	[
		"lowerArm",
		{
			parent: "upperArm",
			place: [0.24, 0, 0],
			weight: 0.0168,
			before: [0.454487771, 0.5417018, 0.5417018, -0.454487771],
			after: [0, Math.SQRT1_2, Math.SQRT1_2, 0],
			limits: [[both("Forearm Twist In-Out", 90)], [], [["Forearm Stretch", 80, -80]]],
			shared: true,
		},
	],
	[
		"hand",
		{
			parent: "lowerArm",
			place: [0.23, 0, 0],
			weight: 0.0152,
			before: ARM_TURN,
			after: ARM_TURN,
			limits: [[], [both("Hand In-Out", 40)], [["Hand Down-Up", 80, -80]]],
		},
	],
	[
		"upperLeg",
		{
			parent: "hips",
			place: [0.08, -0.05, 0],
			weight: 0.1187,
			before: [-0.6123892, 0.3535244, -0.6123892, 0.3535244],
			after: LEG_TURN,
			limits: [
				[both("Upper Leg Twist In-Out", 60)],
				[both("Upper Leg In-Out", 60)],
				[["Upper Leg Front-Back", -90, 50]],
			],
			shared: true,
		},
	],
	[
		"lowerLeg",
		{
			parent: "upperLeg",
			place: [0, -0.38, 0],
			weight: 0.0848,
			before: [-0.06166961, 0.70441246, -0.06166961, 0.70441246],
			after: LEG_TURN,
			limits: [[both("Lower Leg Twist In-Out", 90)], [], [["Lower Leg Stretch", 80, -80]]],
			shared: true,
		},
	],
	[
		"foot",
		{
			parent: "lowerLeg",
			place: [0, -0.39, 0],
			weight: 0.0363,
			before: LEG_TURN,
			after: LEG_TURN,
			limits: [[], [both("Foot Twist In-Out", 30)], [both("Foot Up-Down", 50)]],
		},
	],
]

const isLimb = (name: string): name is Limb => LIMBS.some(([limb]) => limb === name)
const mirrored = ([x, y, z, w]: Quat): Quat => [x, -y, -z, w]
const BONES: [role: Role, bone: Bone, mirror: boolean][] = [
	...TRUNK.map(([role, bone]): [Role, Bone, boolean] => [role, bone, true]),
	...SIDES.flatMap((side) =>
		LIMBS.map(([limb, bone]): [Role, Bone, boolean] => {
			const [x, y, z] = bone.place
			const word = side === "L" ? "Left" : "Right"
			const limits = bone.limits.map((list) => list.map(([name, ...range]) => [`${word} ${name}`, ...range]))
			const parent = isLimb(bone.parent) ? (`${bone.parent}${side}` as const) : bone.parent
			const own = { ...bone, parent, place: [side === "L" ? x : -x, y, z], limits } as Bone
			return [`${limb}${side}`, own, side === "L"]
		}),
	),
]

export const SCALE = 0.9480726
export const HIPS: Vec = [0, 0.9, 0]
export const MUSCLES = new Set(BONES.flatMap(([, { limits }]) => limits.flat().map(([name]) => name)))
export const JOINTS = new Map<Role, Vec>()
for (const [role, { parent, place }] of BONES) JOINTS.set(role, parent ? add(JOINTS.get(parent)!, place) : HIPS)

function add(a: Vec, b: Vec, scale = 1): Vec {
	return [a[0] + b[0] * scale, a[1] + b[1] * scale, a[2] + b[2] * scale]
}
const cross = (a: Vec, b: Vec): Vec => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]

function turnBy({ before, after, limits }: Bone, valueOf: (muscle: string) => number, share: number): Quat {
	const [x, y, z] = limits.map((list) =>
		list.reduce((sum, [name, min, max]) => {
			const value = valueOf(name)
			return sum + ((value < 0 ? -value * min : value * max) * Math.PI) / 180
		}, 0),
	) as Vec
	const swing = unit([0, Math.tan(y / 2), Math.tan(z / 2), 1] as Quat)
	return times(times(before, times(swing, axisTurn([1, 0, 0], x * share))), inverse(after))
}

export interface Root {
	place: Vec
	turn: Quat
}

export function bodyOf(valueOf: (muscle: string) => number, root: Root): { hips: Vec; turns: Map<Role, Quat> } {
	const whole = new Map<Role, Quat>()
	const turns = new Map<Role, Quat>()
	const places = new Map<Role, Vec>()
	let centre: Vec = [0, 0, 0]
	for (const [role, bone, mirror] of BONES) {
		const above = (bone.parent && whole.get(bone.parent)) ?? STILL
		const local = (share: number) => {
			const own = turnBy(bone, valueOf, share)
			return times(above, mirror ? mirrored(own) : own)
		}
		const place = bone.parent ? add(places.get(bone.parent)!, rotate(above, bone.place)) : ([0, 0, 0] as Vec)
		places.set(role, place)
		whole.set(role, local(1))
		turns.set(role, bone.shared ? local(0.5) : whole.get(role)!)
		centre = add(centre, place, bone.weight)
	}
	const at = (role: Role) => places.get(role)!
	const [legs, arms] = [add(at("upperLegL"), at("upperLegR")), add(at("upperArmL"), at("upperArmR"))]
	const up = unit(add(arms, legs, -1))
	const left = add(add(at("upperLegL"), at("upperLegR"), -1), add(at("upperArmL"), at("upperArmR"), -1))
	const front = unit(cross(left, up))
	const hips = times(root.turn, inverse(fromAxes(cross(up, front), up, front)))
	const place = add(root.place.map((v) => v * SCALE) as Vec, rotate(hips, centre), -1)
	return { hips: add(place, HIPS, -1), turns: new Map([...turns].map(([role, turn]) => [role, times(hips, turn)])) }
}

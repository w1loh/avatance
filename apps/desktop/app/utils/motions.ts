import { SIDES, type Rig, type Role, type Side, type Trunk } from "./humanoid"
import { arc, chain, identity, multiply, rotation, transform, translation, type Mat, type Vec } from "./matrix"

interface Bend {
	upper: Vec
	lower: Vec
}

interface Stance {
	trunk?: Partial<Record<Trunk, Vec>>
	arms?: Record<Side, Bend>
	legs?: Record<Side, Bend>
	feet?: Record<Side, number>
}

export interface Motion {
	id: string
	label: string
	period: number
	at: (time: number) => Stance
}

const TURN = Math.PI * 2
const both = <T>(value: T): Record<Side, T> => ({ L: value, R: value })
const still = (id: string, label: string, stance: Stance): Motion => ({ id, label, period: 0, at: () => stance })
const swing = (degrees: number, out: number): Vec => {
	const angle = (degrees * Math.PI) / 180
	return [out, -Math.cos(angle), Math.sin(angle)]
}

const RELAXED: Bend = { upper: [0.22, -1, 0], lower: [0.12, -1, 0.14] }

function idle(time: number): Stance {
	const breath = Math.sin((time / 4) * TURN)
	const drift = Math.sin((time / 8) * TURN)
	return {
		trunk: {
			spine: [breath * 0.6, drift, 0],
			chest: [-breath * 1.4, 0, 0],
			neck: [breath * 0.6, 0, 0],
			head: [breath * 0.6, drift * 3, drift],
		},
		arms: both({
			upper: [0.22 + breath * 0.015, -1, 0],
			lower: [0.12 + breath * 0.01, -1, 0.14 + breath * 0.015],
		}),
	}
}

function stride(phase: number): { leg: Bend; foot: number } {
	const thigh = 2 + 23 * Math.sin(phase)
	const knee = 5 + 48 * Math.max(0, Math.cos(phase)) ** 1.5
	const lift = Math.max(0, knee - thigh - 12) * 0.6
	return {
		leg: { upper: swing(thigh, 0.02), lower: swing(thigh - knee, 0) },
		foot: lift - Math.max(0, Math.sin(phase) - 0.7) * 30,
	}
}

function walk(time: number): Stance {
	const phase = (time / 1.1) * TURN
	const steps = { L: stride(phase), R: stride(phase + Math.PI) }
	const turn = Math.sin(phase)
	const arm = (angle: number): Bend => ({ upper: swing(angle, 0.2), lower: swing(angle + 16, 0.08) })
	return {
		trunk: { hips: [2, -4 * turn, 0], spine: [0, 3 * turn, 0], chest: [0, 5 * turn, 0], head: [-1, -4 * turn, 0] },
		arms: { L: arm(-22 * turn), R: arm(22 * turn) },
		legs: { L: steps.L.leg, R: steps.R.leg },
		feet: { L: steps.L.foot, R: steps.R.foot },
	}
}

const wave = (time: number): Stance => ({
	...idle(time),
	arms: { L: RELAXED, R: { upper: [0.9, 0.1, 0.2], lower: [0.15 + 0.3 * Math.sin((time / 0.8) * TURN), 1, 0.15] } },
})

export const MOTIONS: Motion[] = [
	still("stand", "自然に立つ", { arms: both(RELAXED) }),
	still("spread", "T ポーズ", { arms: both({ upper: [1, 0, 0], lower: [1, 0, 0] }) }),
	still("waist", "腰に手を当てる", { arms: both({ upper: [0.7, -0.75, -0.2], lower: [-0.75, -0.5, 0.35] }) }),
	still("cheer", "両手を上げる", { arms: both({ upper: [0.45, 1, 0], lower: [0.15, 1, 0.05] }) }),
	still("sit", "椅子に座る", {
		arms: both({ upper: [0.15, -1, 0.3], lower: [-0.08, -0.4, 1] }),
		legs: both({ upper: [0.1, -0.05, 1], lower: [0, -1, 0] }),
	}),
	{ id: "wave", label: "手を振る", period: 8, at: wave },
	{ id: "idle", label: "待機", period: 8, at: idle },
	{ id: "walk", label: "歩行", period: 1.1, at: walk },
]

const TRUNK: Trunk[] = ["hips", "spine", "chest", "neck", "head"]
const LIMBS = [
	["arms", "chest", "upperArm", "lowerArm", "hand"],
	["legs", "hips", "upperLeg", "lowerLeg", "foot"],
] as const

function facing([x, , z]: Vec): { to: Mat; from: Mat } {
	const to = identity()
	const from = identity()
	to.set([x, 0, z], 0)
	to.set([-z, 0, x], 8)
	from.set([x, 0, -z], 0)
	from.set([z, 0, x], 8)
	return { to, from }
}

function turns({ joints, left }: Rig, stance: Stance): Map<Role, Mat> {
	const { to, from } = facing(left)
	const inFrame = (degrees: Vec) => chain(to, rotation(degrees), from)
	const found = new Map<Role, Mat>()
	let above = identity()
	for (const role of TRUNK) {
		above = multiply(above, inFrame(stance.trunk?.[role] ?? [0, 0, 0]))
		found.set(role, above)
	}
	const between = (a: Role, b: Role): Vec | null => {
		const [p, q] = [joints.get(a), joints.get(b)]
		return p && q ? [q[0] - p[0], q[1] - p[1], q[2] - p[2]] : null
	}
	for (const [kind, base, upper, lower, end] of LIMBS)
		for (const side of SIDES) {
			const bend = stance[kind]?.[side]
			const root = found.get(base)!
			const aim = ([x, y, z]: Vec) => transform(multiply(root, to), side === "L" ? x : -x, y, z)
			const point = (held: Mat, rest: Vec | null, target: Vec | undefined) =>
				rest && target ? multiply(arc(transform(held, ...rest), aim(target)), held) : held
			const first = point(root, between(`${upper}${side}`, `${lower}${side}`), bend?.upper)
			const second = point(first, between(`${lower}${side}`, `${end}${side}`), bend?.lower)
			found.set(`${upper}${side}`, first)
			found.set(`${lower}${side}`, second)
			found.set(`${end}${side}`, kind === "arms" ? second : inFrame([stance.feet?.[side] ?? 0, 0, 0]))
		}
	return found
}

const PARENTS: Role[][] = [
	TRUNK,
	...SIDES.flatMap((side): Role[][] => [
		["hips", "spine", "chest", `upperArm${side}`, `lowerArm${side}`, `hand${side}`],
		["hips", `upperLeg${side}`, `lowerLeg${side}`, `foot${side}`],
	]),
]

function place({ joints, left }: Rig, turned: Map<Role, Mat>): Map<Role, Mat> {
	const placed = new Map<Role, Mat>()
	for (const line of PARENTS) {
		let above = identity()
		for (const role of line) {
			const joint = joints.get(role)
			if (!joint) continue
			const known = placed.get(role)
			above = known ?? chain(translation(transform(above, ...joint)), turned.get(role)!, translation(joint, -1))
			placed.set(role, above)
		}
	}
	const drops = SIDES.flatMap((side) => {
		const [foot, thigh, moved] = [
			joints.get(`foot${side}`),
			joints.get(`upperLeg${side}`),
			placed.get(`foot${side}`),
		]
		if (!foot || !thigh || !moved) return []
		const length = Math.hypot(thigh[0] - foot[0], thigh[1] - foot[1], thigh[2] - foot[2])
		const sole = foot[1] - length * 0.08
		return [0, length * 0.16].map(
			(ahead) => transform(moved, foot[0] - left[2] * ahead, sole, foot[2] + left[0] * ahead)[1] - sole,
		)
	})
	if (drops.length) {
		const ground = translation([0, -Math.min(...drops), 0])
		for (const [role, matrix] of placed) placed.set(role, multiply(ground, matrix))
	}
	return placed
}

export const restPose = (count: number) => {
	const out = new Float32Array(count * 16)
	for (let i = 0; i < count; i++) out.set(identity(), i * 16)
	return out
}

export function poseOf(rig: Rig, motion: Motion, time: number): Float32Array {
	const placed = place(rig, turns(rig, motion.at(time)))
	const out = restPose(rig.bones.length)
	rig.bones.forEach(({ parent }, i) => {
		const own = placed.get(rig.roles[i]!)
		if (own) out.set(own, i * 16)
		else if (parent >= 0) out.copyWithin(i * 16, parent * 16, parent * 16 + 16)
	})
	return out
}

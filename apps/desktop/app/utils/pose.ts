import { SIDES, type Rig, type Role } from "./humanoid"
import { arc, chain, identity, restPose, transform, translation, type Mat, type Vec } from "./matrix"
import type { Arm, Motion } from "./motions"
import { snapshot, type Recording, type Snapshot, type Take } from "./recording"

export type Pose = Map<Role, Mat>

const CHAINS: Role[][] = [
	["hips", "spine", "chest", "neck", "head"],
	...SIDES.flatMap((side): Role[][] => [
		["hips", "spine", "chest", `shoulder${side}`, `upperArm${side}`, `lowerArm${side}`, `hand${side}`],
		["hips", `upperLeg${side}`, `lowerLeg${side}`, `foot${side}`],
	]),
]
const GROUND_SAMPLES = 24

interface Fit {
	leg: number
	to: Mat
	from: Mat
	starts: Map<Role, Mat>
	grounds: Map<Take, number>
}
const fits = new WeakMap<Recording, WeakMap<Rig["joints"], Fit>>()

function facing([x, , z]: Vec): { to: Mat; from: Mat } {
	const to = identity()
	const from = identity()
	to.set([x, 0, z], 0)
	to.set([-z, 0, x], 8)
	from.set([x, 0, -z], 0)
	from.set([z, 0, x], 8)
	return { to, from }
}

function between({ joints }: Pick<Rig, "joints">, a: Role, b: Role): Vec {
	const [p, q] = [joints.get(a), joints.get(b)]
	return p && q ? [q[0] - p[0], q[1] - p[1], q[2] - p[2]] : [0, 0, 0]
}

export function legOf(joints: Rig["joints"]): number {
	const rig = { joints }
	const lengths = SIDES.map(
		(side) =>
			Math.hypot(...between(rig, `upperLeg${side}`, `lowerLeg${side}`)) +
			Math.hypot(...between(rig, `lowerLeg${side}`, `foot${side}`)),
	)
	return Math.max(...lengths)
}

const aim = (rest: Vec, target: Vec) => (Math.hypot(...rest) > 0 ? arc(rest, target) : identity())

function place({ joints }: Rig, turns: Map<Role, Mat>, offset: Vec): Pose {
	const placed: Pose = new Map()
	for (const line of CHAINS) {
		let above = translation(offset)
		for (const role of line) {
			const joint = joints.get(role)
			if (!joint) continue
			above =
				placed.get(role) ??
				chain(translation(transform(above, ...joint)), turns.get(role) ?? identity(), translation(joint, -1))
			placed.set(role, above)
		}
	}
	return placed
}

function heightOf({ joints, left }: Rig, leg: number, placed: Pose): number {
	const heights = SIDES.flatMap((side) => {
		const [foot, moved] = [joints.get(`foot${side}`), placed.get(`foot${side}`)]
		if (!foot || !moved) return []
		const sole = foot[1] - leg * 0.08
		return [0, leg * 0.16].map(
			(ahead) => transform(moved, foot[0] - left[2] * ahead, sole, foot[2] + left[0] * ahead)[1] - sole,
		)
	})
	return heights.length ? Math.min(...heights) : 0
}

function hold(rig: Rig, { upper, lower }: Arm): Map<Role, Mat> {
	const { to } = facing(rig.left)
	return new Map(
		SIDES.flatMap((side): [Role, Mat][] => {
			const point = ([x, y, z]: Vec) => transform(to, side === "L" ? x : -x, y, z)
			const first = aim(between(rig, `upperArm${side}`, `lowerArm${side}`), point(upper))
			const second = aim(between(rig, `lowerArm${side}`, `hand${side}`), point(lower))
			return [
				[`upperArm${side}`, first],
				[`lowerArm${side}`, second],
				[`hand${side}`, second],
			]
		}),
	)
}

function fitOf(rig: Rig, recording: Recording): Fit {
	const { limbs } = recording
	const own = fits.get(recording) ?? new WeakMap<Rig["joints"], Fit>()
	fits.set(recording, own)
	const known = own.get(rig.joints)
	if (known) return known
	const { to, from } = facing(rig.left)
	const straight = (role: Role, next: Role) => {
		const limb = limbs[role]
		return limb ? aim(between(rig, role, next), transform(to, ...limb)) : identity()
	}
	const starts = new Map(
		SIDES.flatMap((side): [Role, Mat][] => {
			const lower = straight(`lowerArm${side}`, `hand${side}`)
			return [
				[`upperArm${side}`, straight(`upperArm${side}`, `lowerArm${side}`)],
				[`lowerArm${side}`, lower],
				[`hand${side}`, lower],
				[`upperLeg${side}`, straight(`upperLeg${side}`, `lowerLeg${side}`)],
				[`lowerLeg${side}`, straight(`lowerLeg${side}`, `foot${side}`)],
			]
		}),
	)
	const fit = { leg: legOf(rig.joints), to, from, starts, grounds: new Map() }
	own.set(rig.joints, fit)
	return fit
}

function replay(rig: Rig, { leg, to, from, starts }: Fit, { hips, turns }: Snapshot, lift = 0): Pose {
	const turned = new Map(
		[...turns].map(([role, turn]) => [role, chain(to, turn, from, starts.get(role) ?? identity())]),
	)
	const [x, y, z] = transform(to, ...(hips.map((v) => v * leg) as Vec))
	return place(rig, turned, [x, y + lift, z])
}

function groundOf(rig: Rig, fit: Fit, recording: Recording, take: Take): number {
	const found = fit.grounds.get(take)
	if (found !== undefined) return found
	const heights = Array.from({ length: GROUND_SAMPLES }, (_, i) =>
		heightOf(rig, fit.leg, replay(rig, fit, snapshot(recording, take, (take.length * i) / GROUND_SAMPLES))),
	)
	const ground = Math.min(...heights)
	fit.grounds.set(take, ground)
	return ground
}

export function poseAt(rig: Rig, { id, arm }: Motion, recording: Recording | null, time: number): Pose | null {
	if (arm) return place(rig, hold(rig, arm), [0, 0, 0])
	const take = recording?.takes.get(id)
	if (!recording || !take) return null
	const fit = fitOf(rig, recording)
	return replay(rig, fit, snapshot(recording, take, time), -groundOf(rig, fit, recording, take))
}

export function spread({ bones, roles, snaps }: Rig, pose: Pose | null): Float32Array {
	const out = restPose(bones.length)
	const done = new Set<number>()
	const visit = (i: number) => {
		if (done.has(i)) return
		done.add(i)
		const { parent } = bones[i]!
		const [own, snap] = [pose?.get(roles[i]!), snaps.get(i)]
		if (own || snap) return out.set(own && snap ? chain(own, snap) : (own ?? snap)!, i * 16)
		if (parent < 0) return
		visit(parent)
		out.copyWithin(i * 16, parent * 16, parent * 16 + 16)
	}
	for (let i = 0; i < bones.length; i++) visit(i)
	return out
}

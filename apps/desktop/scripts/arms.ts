import { SIDES, type Role } from "../app/utils/humanoid"
import type { Vec } from "../app/utils/matrix"
import { axisTurn, inverse, rotate, times, unit, type Quat } from "../app/utils/quaternion"
import type { Recording, Take } from "../app/utils/recording"

const CLOSE = (16 * Math.PI) / 180
const SHARE = 0.25
const RAISED = [-0.3, -0.1] as const
const SCALE = 32767

function smooth(value: number, [from, to]: readonly [number, number]) {
	const at = Math.min(1, Math.max(0, (value - from) / (to - from)))
	return at * at * (3 - 2 * at)
}

export function closing([x, y, z]: Vec): Quat {
	const open = Math.asin(Math.min(1, Math.abs(x)))
	const angle = Math.max(0, open - CLOSE) * (1 - SHARE) * (1 - smooth(y, RAISED))
	const axis = unit([0, -z, y].map((v) => v * Math.sign(x)) as Vec)
	return axisTurn(axis, angle)
}

export function closeArms({ roles, limbs, takes }: Recording): Recording {
	const close = ({ length, frames, values }: Take): Take => {
		const out = values.slice()
		const width = values.length / frames
		for (let start = 0; start < values.length; start += width) {
			const at = (role: Role) => start + 3 + roles.indexOf(role) * 4
			const turnOf = (role: Role) => unit([...values.subarray(at(role), at(role) + 4)]) as Quat
			const chest = turnOf("chest")
			for (const side of SIDES) {
				const [upper, lower] = ([`upperArm${side}`, `lowerArm${side}`] as const).map((role) =>
					rotate(turnOf(role), limbs[role]!),
				) as [Vec, Vec]
				const aim = rotate(inverse(chest), unit(upper.map((v, i) => v + lower[i]!) as Vec))
				const turn = times(times(chest, closing(aim)), inverse(chest))
				for (const role of [`upperArm${side}`, `lowerArm${side}`, `hand${side}`] as const)
					out.set(
						times(turn, turnOf(role)).map((v) => Math.round(v * SCALE)),
						at(role),
					)
			}
		}
		return { length, frames, values: out }
	}
	return { roles, limbs, takes: new Map([...takes].map(([id, take]) => [id, close(take)])) }
}

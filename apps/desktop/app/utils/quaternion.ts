import type { Mat, Vec } from "./matrix"

export type Quat = [number, number, number, number]

export const STILL: Quat = [0, 0, 0, 1]

export const times = ([ax, ay, az, aw]: Quat, [bx, by, bz, bw]: Quat): Quat => [
	aw * bx + ax * bw + ay * bz - az * by,
	aw * by - ax * bz + ay * bw + az * bx,
	aw * bz + ax * by - ay * bx + az * bw,
	aw * bw - ax * bx - ay * by - az * bz,
]

export const inverse = ([x, y, z, w]: Quat): Quat => [-x, -y, -z, w]

export const unit = <T extends number[]>(v: T) => {
	const size = Math.hypot(...v) || 1
	return v.map((n) => n / size) as T
}

export const rotate = (q: Quat, v: Vec) => times(times(q, [...v, 0]), inverse(q)).slice(0, 3) as Vec

export const axisTurn = ([x, y, z]: Vec, radians: number): Quat => {
	const s = Math.sin(radians / 2)
	return [x * s, y * s, z * s, Math.cos(radians / 2)]
}

export function fromAxes(x: Vec, y: Vec, z: Vec): Quat {
	const [a, e, i] = [x[0], y[1], z[2]]
	const trace = a + e + i
	if (trace > 0) return unit([y[2] - z[1], z[0] - x[2], x[1] - y[0], 1 + trace])
	if (a >= e && a >= i) return unit([1 + a - e - i, x[1] + y[0], x[2] + z[0], y[2] - z[1]])
	if (e >= i) return unit([x[1] + y[0], 1 + e - a - i, y[2] + z[1], z[0] - x[2]])
	return unit([x[2] + z[0], y[2] + z[1], 1 + i - a - e, x[1] - y[0]])
}

export const turnOf = (m: Mat): Quat =>
	fromAxes(unit([m[0]!, m[1]!, m[2]!]), unit([m[4]!, m[5]!, m[6]!]), unit([m[8]!, m[9]!, m[10]!]))

export function between(a: Quat, b: Quat, share: number): Quat {
	const sign = a.reduce((sum, v, i) => sum + v * b[i]!, 0) < 0 ? -1 : 1
	return unit(a.map((v, i) => v + (b[i]! * sign - v) * share) as Quat)
}

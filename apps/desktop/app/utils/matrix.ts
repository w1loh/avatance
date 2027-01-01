export type Mat = Float64Array
export type Vec = [number, number, number]

export const identity = (): Mat => new Float64Array([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1])

export const restPose = (count: number) => {
	const out = new Float32Array(count * 16)
	for (let i = 0; i < count; i++) out.set(identity(), i * 16)
	return out
}

export function multiply(a: Mat, b: Mat): Mat {
	const out = new Float64Array(16)
	for (let c = 0; c < 4; c++)
		for (let r = 0; r < 4; r++)
			out[c * 4 + r] =
				a[r]! * b[c * 4]! + a[4 + r]! * b[c * 4 + 1]! + a[8 + r]! * b[c * 4 + 2]! + a[12 + r]! * b[c * 4 + 3]!
	return out
}

export const chain = (...mats: Mat[]) => mats.reduce(multiply, identity())

export const determinant = (m: Mat) =>
	m[0]! * (m[5]! * m[10]! - m[6]! * m[9]!) -
	m[4]! * (m[1]! * m[10]! - m[2]! * m[9]!) +
	m[8]! * (m[1]! * m[6]! - m[2]! * m[5]!)

export function invert(m: Mat): Mat | null {
	const [a, b, c, , d, e, f, , g, h, i] = m as unknown as number[]
	const [x, y, z] = [e! * i! - f! * h!, f! * g! - d! * i!, d! * h! - e! * g!]
	const size = determinant(m)
	if (!size || !Number.isFinite(size)) return null
	const out = identity()
	out.set([x / size, (c! * h! - b! * i!) / size, (b! * f! - c! * e!) / size], 0)
	out.set([y / size, (a! * i! - c! * g!) / size, (c! * d! - a! * f!) / size], 4)
	out.set([z / size, (b! * g! - a! * h!) / size, (a! * e! - b! * d!) / size], 8)
	const [tx, ty, tz] = transform(out, m[12]!, m[13]!, m[14]!)
	out.set([-tx, -ty, -tz], 12)
	return out
}

export function mirrored(m: Mat): Mat {
	const out = Float64Array.from(m)
	for (const i of [1, 2, 4, 8, 12]) out[i] = -out[i]!
	return out
}

export function translation([x, y, z]: Vec, sign = 1): Mat {
	const m = identity()
	m[12] = x * sign
	m[13] = y * sign
	m[14] = z * sign
	return m
}

export function scaling([x, y, z]: Vec): Mat {
	const m = identity()
	m[0] = x
	m[5] = y
	m[10] = z
	return m
}

export function rotation([x, y, z]: Vec, inverse = false): Mat {
	const [cx, cy, cz] = [x, y, z].map((v) => Math.cos((v * Math.PI) / 180)) as Vec
	const [sx, sy, sz] = [x, y, z].map((v) => Math.sin((v * Math.PI) / 180)) as Vec
	const m = identity()
	const r = [
		[cy * cz, sx * sy * cz - cx * sz, cx * sy * cz + sx * sz],
		[cy * sz, sx * sy * sz + cx * cz, cx * sy * sz - sx * cz],
		[-sy, sx * cy, cx * cy],
	]
	for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) m[j * 4 + i] = inverse ? r[j]![i]! : r[i]![j]!
	return m
}

export function turn(radians: number, a: number, b: number): Mat {
	const m = identity()
	const [c, s] = [Math.cos(radians), Math.sin(radians)]
	m[a * 4 + a] = c
	m[b * 4 + a] = -s
	m[a * 4 + b] = s
	m[b * 4 + b] = c
	return m
}

export function fromQuaternion([x, y, z, w]: [number, number, number, number]): Mat {
	const m = identity()
	m.set([1 - 2 * (y * y + z * z), 2 * (x * y + z * w), 2 * (x * z - y * w)], 0)
	m.set([2 * (x * y - z * w), 1 - 2 * (x * x + z * z), 2 * (y * z + x * w)], 4)
	m.set([2 * (x * z + y * w), 2 * (y * z - x * w), 1 - 2 * (x * x + y * y)], 8)
	return m
}

function halfTurn(axis: Vec): Mat {
	const m = identity()
	for (let c = 0; c < 3; c++) for (let r = 0; r < 3; r++) m[c * 4 + r] = 2 * axis[r]! * axis[c]! - (r === c ? 1 : 0)
	return m
}

export function arc(from: Vec, to: Vec): Mat {
	const unit = (v: Vec) => v.map((n) => n / (Math.hypot(...v) || 1)) as Vec
	const [a, b] = [unit(from), unit(to)]
	const [x, y, z] = [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]
	const cos = a[0] * b[0] + a[1] * b[1] + a[2] * b[2]
	if (cos < -0.9999) return halfTurn(unit(Math.abs(a[1]) < 0.9 ? [-a[2], 0, a[0]] : [0, -a[2], a[1]]))
	const k = 1 / (1 + cos)
	const m = identity()
	m.set([x * x * k + cos, x * y * k + z, x * z * k - y], 0)
	m.set([x * y * k - z, y * y * k + cos, y * z * k + x], 4)
	m.set([x * z * k + y, y * z * k - x, z * z * k + cos], 8)
	return m
}

export function perspective(fov: number, aspect: number, near: number, far: number): Float32Array {
	const f = 1 / Math.tan(fov / 2)
	const m = new Float32Array(16)
	m[0] = f / aspect
	m[5] = f
	m[10] = (far + near) / (near - far)
	m[11] = -1
	m[14] = (2 * far * near) / (near - far)
	return m
}

export function orthographic(half: number, aspect: number, near: number, far: number): Float32Array {
	const m = new Float32Array(16)
	m[0] = 1 / (half * aspect)
	m[5] = 1 / half
	m[10] = -2 / (far - near)
	m[14] = -(far + near) / (far - near)
	m[15] = 1
	return m
}

export const transform = (m: Mat, x: number, y: number, z: number): Vec => [
	m[0]! * x + m[4]! * y + m[8]! * z + m[12]!,
	m[1]! * x + m[5]! * y + m[9]! * z + m[13]!,
	m[2]! * x + m[6]! * y + m[10]! * z + m[14]!,
]

export const direction = (m: Mat, x: number, y: number, z: number): Vec => [
	m[0]! * x + m[4]! * y + m[8]! * z,
	m[1]! * x + m[5]! * y + m[9]! * z,
	m[2]! * x + m[6]! * y + m[10]! * z,
]

export const depthOf = (view: Float32Array, [x, y, z]: Vec | number[]) =>
	-(view[2]! * x! + view[6]! * y! + view[10]! * z! + view[14]!)

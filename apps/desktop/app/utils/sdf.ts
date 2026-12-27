const FAR = 1e20

function sweep(grid: Float64Array, start: number, stride: number, length: number, line: Float64Array) {
	const hulls = new Int32Array(length)
	const bounds = new Float64Array(length + 1)
	for (let i = 0; i < length; i++) line[i] = grid[start + i * stride]!
	bounds[0] = -FAR
	bounds[1] = FAR
	let k = 0
	for (let q = 1; q < length; q++) {
		let cross: number
		do {
			const r = hulls[k]!
			cross = (line[q]! - line[r]! + q * q - r * r) / (q - r) / 2
		} while (cross <= bounds[k]! && --k > -1)
		hulls[++k] = q
		bounds[k] = cross
		bounds[k + 1] = FAR
	}
	k = 0
	for (let q = 0; q < length; q++) {
		while (bounds[k + 1]! < q) k++
		const r = hulls[k]!
		grid[start + q * stride] = line[r]! + (q - r) ** 2
	}
}

function spread(grid: Float64Array, width: number, height: number) {
	const line = new Float64Array(Math.max(width, height))
	for (let x = 0; x < width; x++) sweep(grid, x, width, height, line)
	for (let y = 0; y < height; y++) sweep(grid, y * width, 1, width, line)
}

export function signedDistance(coverage: ArrayLike<number>, width: number, height: number): Float64Array {
	const outer = new Float64Array(width * height)
	const inner = new Float64Array(width * height)
	for (let i = 0; i < outer.length; i++) {
		const a = coverage[i]! / 255
		outer[i] = a === 1 ? 0 : a === 0 ? FAR : Math.max(0, 0.5 - a) ** 2
		inner[i] = a === 0 ? 0 : a === 1 ? FAR : Math.max(0, a - 0.5) ** 2
	}
	spread(outer, width, height)
	spread(inner, width, height)
	return outer.map((v, i) => Math.sqrt(v) - Math.sqrt(inner[i]!))
}

const STEPS = 6

export interface Slab {
	positions: number[]
	normals: number[]
	triangles: number[]
	edges: number[]
}

export function roundedSlab(width: number, height: number, radius: number, near: number, far: number): Slab {
	const rim = [0, 1, 2, 3].flatMap((corner) =>
		Array.from({ length: STEPS + 1 }, (_, step) => {
			const angle = ((corner + step / STEPS) * Math.PI) / 2
			const [nx, ny] = [Math.cos(angle), Math.sin(angle)]
			const x = (corner === 0 || corner === 3 ? 1 : -1) * (width / 2 - radius) + nx * radius
			const y = (corner < 2 ? 1 : -1) * (height / 2 - radius) + ny * radius
			return { x, y, nx, ny }
		}),
	)
	const count = rim.length
	const slab: Slab = { positions: [], normals: [], triangles: [], edges: [] }
	const ring = (z: number, normal: (one: (typeof rim)[number]) => number[]) => {
		for (const one of rim) {
			slab.positions.push(one.x, one.y, z)
			slab.normals.push(...normal(one))
		}
	}
	const facing = Math.sign(near - far)
	ring(near, () => [0, 0, facing])
	ring(far, () => [0, 0, -facing])
	ring(near, ({ nx, ny }) => [nx, ny, 0])
	ring(far, ({ nx, ny }) => [nx, ny, 0])
	const face = (a: number, b: number, c: number) => slab.triangles.push(...(facing > 0 ? [a, b, c] : [a, c, b]))
	for (let i = 1; i < count - 1; i++) {
		face(0, i, i + 1)
		face(count, count + i + 1, count + i)
	}
	for (let i = 0; i < count; i++) {
		const next = (i + 1) % count
		const [a, b, c, d] = [i, next, count + i, count + next].map((v) => v + count * 2) as [
			number,
			number,
			number,
			number,
		]
		face(a, c, b)
		face(b, c, d)
		slab.edges.push(i, next, count + i, count + next)
	}
	return slab
}

import { strongest } from "./deform"
import { chain, scaling, transform, type Mat, type Vec } from "./matrix"
import { blend } from "./mesh"
import type { FileMesh } from "./model-file"

export const METERS = 1 / 100
const MAX_SAMPLES = 64

export interface Geometry {
	positions: Float32Array
	uvs: Float32Array
}
export interface Shaped extends Geometry {
	ranges: Map<number, [start: number, count: number]>
	samples: Vec[]
}

function placePoints({ surface, matrix, node, skin }: FileMesh, size: number, moves: Mat[] | null): Float64Array {
	const { points } = surface
	const placed = new Float64Array(points.length)
	const local = chain(scaling([size, size, size]), matrix)
	for (let i = 0; i * 3 + 2 < points.length; i++) {
		let place = transform(local, points[i * 3]!, points[i * 3 + 1]!, points[i * 3 + 2]!)
		if (moves) {
			const joints = skin?.joints[i]
			place = transform(blend(joints ? strongest(joints, skin!.weights[i]!) : [[node, 1]], moves), ...place)
		}
		for (let k = 0; k < 3; k++) placed[i * 3 + k] = place[k]! * METERS
	}
	return placed
}

const vertexOf = (raw: number) => (raw < 0 ? ~raw : raw)

function eachPolygon(
	{ points, corners, slots }: FileMesh["surface"],
	use: (slot: number, from: number, to: number) => void,
) {
	const count = Math.floor(points.length / 3)
	let [from, polygon, isWhole] = [0, 0, true]
	for (let corner = 0; corner < corners.length; corner++) {
		const raw = corners[corner]!
		if (vertexOf(raw) >= count) isWhole = false
		if (raw >= 0) continue
		if (isWhole && corner - from > 1) use((slots.length === 1 ? slots[0] : slots[polygon]) ?? 0, from, corner)
		polygon++
		from = corner + 1
		isWhole = true
	}
}

export function countCorners({ surface }: FileMesh): Map<number, number> {
	const counts = new Map<number, number>()
	eachPolygon(surface, (slot, from, to) => counts.set(slot, (counts.get(slot) ?? 0) + (to - from - 1) * 3))
	return counts
}

export function shapeOf(mesh: FileMesh, counts: Map<number, number>, size: number, moves: Mat[] | null): Shaped {
	const { corners, uvOf } = mesh.surface
	const placed = placePoints(mesh, size, moves)
	const ranges: Shaped["ranges"] = new Map()
	const ends = new Map<number, number>()
	let total = 0
	for (const [slot, count] of counts) {
		ranges.set(slot, [total, count])
		ends.set(slot, total)
		total += count
	}
	const positions = new Float32Array(total * 3)
	const uvs = new Float32Array(total * 2)
	const put = (at: number, corner: number) => {
		const vertex = vertexOf(corners[corner]!)
		for (let k = 0; k < 3; k++) positions[at * 3 + k] = placed[vertex * 3 + k]!
		uvs.set(uvOf(vertex, corner), at * 2)
	}
	eachPolygon(mesh.surface, (slot, from, to) => {
		let at = ends.get(slot)!
		for (let corner = from + 1; corner < to; corner++) {
			put(at++, from)
			put(at++, corner)
			put(at++, corner + 1)
		}
		ends.set(slot, at)
	})
	const step = Math.max(1, Math.ceil(total / MAX_SAMPLES))
	const samples: Vec[] = []
	for (let i = 0; i < total; i += step) samples.push([...positions.subarray(i * 3, i * 3 + 3)] as Vec)
	return { positions, uvs, ranges, samples }
}

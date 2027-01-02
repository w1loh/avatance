import { direction, transform, type Mat, type Vec } from "./matrix"
import type { WorldDraw } from "./world"
import type { Geometry } from "./world-shape"

const EYE = 1.6
const HEADROOM = 0.7
const ROOF = 12
const NEARBY = 60
const SHARE = 0.8
const ROOM = { least: 4, most: 29, roofed: 12 }

export interface Outlook {
	eye: Vec
	ahead: Vec
	room: number
	cut: number
	roofed: boolean
}

function roomOf(samples: Vec[], [x, , z]: Vec): number {
	const far = samples.map((v) => Math.hypot(v[0] - x, v[2] - z)).filter((distance) => distance < NEARBY)
	far.sort((a, b) => a - b)
	return Math.min(ROOM.most, Math.max(ROOM.least, far[Math.floor(far.length * SHARE)] ?? ROOM.most))
}

export function isBelow([x, y, z]: Vec, a: Vec, b: Vec, c: Vec): boolean {
	const area = (b[0] - a[0]) * (c[2] - a[2]) - (c[0] - a[0]) * (b[2] - a[2])
	if (Math.abs(area) < 1e-9) return false
	const u = ((b[0] - x) * (c[2] - z) - (c[0] - x) * (b[2] - z)) / area
	const v = ((c[0] - x) * (a[2] - z) - (a[0] - x) * (c[2] - z)) / area
	const w = 1 - u - v
	if (u < 0 || v < 0 || w < 0) return false
	const height = u * a[1] + v * b[1] + w * c[1]
	return height > y && height < y + ROOF
}

function hasRoof(geometries: Geometry[], draws: WorldDraw[], eye: Vec): boolean {
	for (const { geometry, start, count, places, look } of draws) {
		if (look?.clear) continue
		const { positions } = geometries[geometry]!
		for (let i = 0; i < places.length; i += 16) {
			const place = Float64Array.from(places.subarray(i, i + 16))
			const at = (k: number) => transform(place, positions[k * 3]!, positions[k * 3 + 1]!, positions[k * 3 + 2]!)
			for (let k = start; k + 2 < start + count; k += 3)
				if (isBelow(eye, at(k), at(k + 1), at(k + 2))) return true
		}
	}
	return false
}

export function outlookOf(
	spawn: Mat | null,
	[min, max]: [Vec, Vec],
	samples: Vec[],
	geometries: Geometry[],
	draws: WorldDraw[],
): Outlook {
	const eye: Vec = spawn
		? [spawn[12]!, spawn[13]! + EYE, spawn[14]!]
		: [(min[0] + max[0]) / 2, min[1] + EYE, (min[2] + max[2]) / 2]
	const room = roomOf(samples, eye)
	return {
		eye,
		ahead: spawn ? direction(spawn, 0, 0, 1) : [0, 0, 1],
		room,
		cut: eye[1] + HEADROOM,
		roofed: room <= ROOM.roofed && hasRoof(geometries, draws, eye),
	}
}

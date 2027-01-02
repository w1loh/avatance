import type { WorldLook } from "../../shared/types"
import { strongest } from "./deform"
import type { Look } from "./looks"
import { chain, direction, identity, mirrored, scaling, transform, type Mat, type Vec } from "./matrix"
import { blend } from "./mesh"
import type { FileMesh, ModelFile } from "./model-file"
import { castAll, newGuesser } from "./prefab"
import { settle } from "./seating"

const METERS = 1 / 100
const EYE = 1.6
const HEADROOM = 0.7
const ROOF = 12
const NEARBY = 60
const SHARE = 0.8
const ROOM = { least: 4, most: 29, roofed: 12 }
const MAX_SAMPLES = 64
const MAX_CORNERS = 12_000_000
const MAX_DRAWN = 12_000_000
const TOO_LARGE = "ワールドが大きすぎるため表示に対応していません。"

export interface Geometry {
	positions: Float32Array
	uvs: Float32Array
}
export interface WorldDraw {
	geometry: number
	start: number
	count: number
	look: Look | null
	center: Vec
	places: Float32Array
}
export interface Outlook {
	eye: Vec
	ahead: Vec
	room: number
	cut: number
	roofed: boolean
}
export interface World {
	geometries: Geometry[]
	draws: WorldDraw[]
	min: Vec
	max: Vec
	outlook: Outlook
}

interface Shaped extends Geometry {
	ranges: Map<number, [start: number, count: number]>
	samples: Vec[]
}

function shapeOf({ surface, matrix, node, skin }: FileMesh, size: number, moves: Mat[] | null): Shaped {
	const { points, corners, slots, uvOf } = surface
	const placed = new Float64Array(points.length)
	const local = chain(scaling([size, size, size]), matrix)
	for (let i = 0; i * 3 + 2 < points.length; i++) {
		let place = transform(local, points[i * 3]!, points[i * 3 + 1]!, points[i * 3 + 2]!)
		if (moves) {
			const joints = skin?.joints[i]
			place = transform(blend(joints ? strongest(joints, skin!.weights[i]!) : [[node, 1]], moves), ...place)
		}
		placed.set(
			place.map((v) => v * METERS),
			i * 3,
		)
	}
	const faces = new Map<number, [vertex: number, corner: number][]>()
	let face: [number, number][] = []
	let polygon = 0
	for (let corner = 0; corner < corners.length; corner++) {
		const raw = corners[corner]!
		face.push([raw < 0 ? ~raw : raw, corner])
		if (raw >= 0) continue
		const slot = (slots.length === 1 ? slots[0] : slots[polygon]) ?? 0
		polygon++
		const found = faces.get(slot) ?? []
		faces.set(slot, found)
		if (face.every(([vertex]) => vertex * 3 + 2 < placed.length))
			for (let i = 1; i + 1 < face.length; i++) found.push(face[0]!, face[i]!, face[i + 1]!)
		face = []
	}
	const count = [...faces.values()].reduce((sum, found) => sum + found.length, 0)
	const positions = new Float32Array(count * 3)
	const uvs = new Float32Array(count * 2)
	const ranges: Shaped["ranges"] = new Map()
	let at = 0
	for (const [slot, found] of faces) {
		ranges.set(slot, [at, found.length])
		for (const [vertex, corner] of found) {
			for (let k = 0; k < 3; k++) positions[at * 3 + k] = placed[vertex * 3 + k]!
			uvs.set(uvOf(vertex, corner), at * 2)
			at++
		}
	}
	const step = Math.max(1, Math.ceil(count / MAX_SAMPLES))
	const samples: Vec[] = []
	for (let i = 0; i < count; i += step) samples.push([...positions.subarray(i * 3, i * 3 + 3)] as Vec)
	return { positions, uvs, ranges, samples }
}

const inMeters = (move: Mat | undefined): Mat => {
	const out = Float64Array.from(move ?? identity())
	for (const i of [12, 13, 14]) out[i] = out[i]! * METERS
	return out
}

const between = (samples: Vec[], pick: (...values: number[]) => number, from: number) =>
	[0, 1, 2].map((axis) => samples.reduce((found, v) => pick(found, v[axis]!), from)) as Vec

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

export function readWorld(look: WorldLook, files: (ModelFile | null)[]): World {
	const { models, materials } = look
	const { placer, roles, seatings } = castAll(look, files, true)
	const sizes = files.map((file, i) => (file?.unit ?? 1) * models[i]!.scale)
	const settled = new Map(
		seatings.flatMap((sets, i) =>
			sets.map((seating) => [seating, settle(files[i]!, sizes[i]!, seating, placer).moves]),
		),
	)
	const guess = newGuesser(materials)
	const shapes: Shaped[] = []
	const shared = new Map<FileMesh, number>()
	const grouped = new Map<string, Omit<WorldDraw, "places" | "center"> & { placed: Mat[] }>()
	const samples: Vec[] = []
	let [corners, drawn] = [0, 0]
	for (const { cast, model, seating } of roles) {
		const { mesh, slots, actor, copies } = cast
		if (!copies || !actor.enabled || actor.off.length) continue
		const moves = settled.get(seating) ?? null
		let geometry = mesh.skin ? undefined : shared.get(mesh)
		if (geometry === undefined) {
			const shape = shapeOf(mesh, sizes[model]!, mesh.skin ? moves : null)
			corners += shape.positions.length / 3
			if (corners > MAX_CORNERS) throw new Error(TOO_LARGE)
			geometry = shapes.push(shape) - 1
			if (!mesh.skin) shared.set(mesh, geometry)
		}
		const shape = shapes[geometry]!
		drawn += shape.positions.length / 9
		if (drawn > MAX_DRAWN) throw new Error(TOO_LARGE)
		const place = mesh.skin ? identity() : inMeters(moves?.[mesh.node])
		for (const sample of shape.samples) samples.push(transform(place, ...sample))
		for (const [at, [start, count]] of shape.ranges) {
			const slot = mesh.order.indexOf(at)
			const name = mesh.materials[at] ?? ""
			const index = slots[slot] ?? models[model]!.remap[name] ?? guess(name)
			const key = `${geometry} ${at} ${index}`
			const group = grouped.get(key) ?? { geometry, start, count, look: materials[index] ?? null, placed: [] }
			grouped.set(key, group)
			group.placed.push(place)
		}
	}
	if (!samples.length) throw new Error("表示できる形状がありません")
	const geometries = shapes.map(({ positions, uvs }) => ({ positions, uvs }))
	const draws = [...grouped.values()].map(({ placed, ...draw }): WorldDraw => {
		const places = new Float32Array(placed.length * 16)
		for (const [i, place] of placed.entries()) places.set(place, i * 16)
		const first = geometries[draw.geometry]!.positions.subarray(draw.start * 3, draw.start * 3 + 3)
		return { ...draw, places, center: transform(placed[0]!, first[0]!, first[1]!, first[2]!) }
	})
	const min = between(samples, Math.min, Infinity)
	const max = between(samples, Math.max, -Infinity)
	const anchor = look.spawn === null ? null : placer.jointAt(look.spawn)
	const spawn = anchor && inMeters(mirrored(anchor.world))
	const eye: Vec = spawn
		? [spawn[12]!, spawn[13]! + EYE, spawn[14]!]
		: [(min[0] + max[0]) / 2, min[1] + EYE, (min[2] + max[2]) / 2]
	const room = roomOf(samples, eye)
	return {
		geometries,
		draws,
		min,
		max,
		outlook: {
			eye,
			ahead: spawn ? direction(spawn, 0, 0, 1) : [0, 0, 1],
			room,
			cut: eye[1] + HEADROOM,
			roofed: room <= ROOM.roofed && hasRoof(geometries, draws, eye),
		},
	}
}

export const buffersOfWorld = ({ geometries, draws }: World) => [
	...geometries.flatMap(({ positions, uvs }) => [positions.buffer, uvs.buffer]),
	...draws.map(({ places }) => places.buffer),
]

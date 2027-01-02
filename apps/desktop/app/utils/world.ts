import type { WorldLook } from "../../shared/types"
import type { Look } from "./looks"
import { identity, mirrored, transform, type Mat, type Vec } from "./matrix"
import type { FileMesh, ModelFile } from "./model-file"
import { castAll, newGuesser } from "./prefab"
import { settle } from "./seating"
import { outlookOf, type Outlook } from "./world-outlook"
import { countCorners, METERS, shapeOf, type Geometry, type Shaped } from "./world-shape"

const MAX_CORNERS = 12_000_000
const MAX_DRAWN = 12_000_000
const TOO_LARGE = "ワールドが大きすぎるため表示に対応していません。"

export interface WorldDraw {
	geometry: number
	start: number
	count: number
	look: Look | null
	center: Vec
	places: Float32Array
}
export interface World {
	geometries: Geometry[]
	draws: WorldDraw[]
	min: Vec
	max: Vec
	missing: number
	outlook: Outlook
}

type Group = Omit<WorldDraw, "places" | "center"> & { placed: Mat[] }

const inMeters = (move: Mat | undefined): Mat => {
	const out = Float64Array.from(move ?? identity())
	for (const i of [12, 13, 14]) out[i] = out[i]! * METERS
	return out
}

const between = (samples: Vec[], pick: (...values: number[]) => number, from: number) =>
	[0, 1, 2].map((axis) => samples.reduce((found, v) => pick(found, v[axis]!), from)) as Vec

function newShapes() {
	const shapes: Shaped[] = []
	const shared = new Map<FileMesh, number>()
	let [corners, drawn] = [0, 0]
	function make(mesh: FileMesh, size: number, moves: Mat[] | null): number {
		const counts = countCorners(mesh)
		for (const count of counts.values()) corners += count
		if (corners > MAX_CORNERS) throw new Error(TOO_LARGE)
		const index = shapes.push(shapeOf(mesh, counts, size, mesh.skin ? moves : null)) - 1
		if (!mesh.skin) shared.set(mesh, index)
		return index
	}
	return {
		shapes,
		indexOf(mesh: FileMesh, size: number, moves: Mat[] | null): number {
			const index = shared.get(mesh) ?? make(mesh, size, moves)
			drawn += shapes[index]!.positions.length / 9
			if (drawn > MAX_DRAWN) throw new Error(TOO_LARGE)
			return index
		},
	}
}

function toDraw({ placed, ...draw }: Group, { positions }: Geometry): WorldDraw {
	const places = new Float32Array(placed.length * 16)
	for (const [i, place] of placed.entries()) places.set(place, i * 16)
	const [x, y, z] = positions.subarray(draw.start * 3, draw.start * 3 + 3)
	return { ...draw, places, center: transform(placed[0]!, x!, y!, z!) }
}

function gather({ models, materials }: WorldLook, files: (ModelFile | null)[], cast: ReturnType<typeof castAll>) {
	const sizes = files.map((file, i) => (file?.unit ?? 1) * models[i]!.scale)
	const settled = new Map(
		cast.seatings.flatMap((sets, i) =>
			sets.map((seating) => [seating, settle(files[i]!, sizes[i]!, seating, cast.placer).moves]),
		),
	)
	const guess = newGuesser(materials)
	const { shapes, indexOf } = newShapes()
	const groups = new Map<string, Group>()
	const samples: Vec[] = []
	for (const { cast: casting, model, seating } of cast.roles) {
		const { mesh, slots, actor, copies } = casting
		if (!copies || !actor.enabled || actor.off.length) continue
		const moves = settled.get(seating) ?? null
		const geometry = indexOf(mesh, sizes[model]!, moves)
		const shape = shapes[geometry]!
		const place = mesh.skin ? identity() : inMeters(moves?.[mesh.node])
		for (const sample of shape.samples) samples.push(transform(place, ...sample))
		for (const [slot, [start, count]] of shape.ranges) {
			const name = mesh.materials[slot] ?? ""
			const index = slots[mesh.order.indexOf(slot)] ?? models[model]!.remap[name] ?? guess(name)
			const key = `${geometry} ${slot} ${index}`
			const group = groups.get(key) ?? { geometry, start, count, look: materials[index] ?? null, placed: [] }
			groups.set(key, group)
			group.placed.push(place)
		}
	}
	return {
		geometries: shapes.map(({ positions, uvs }) => ({ positions, uvs })),
		draws: [...groups.values()].map((group) => toDraw(group, shapes[group.geometry]!)),
		samples,
	}
}

export function readWorld(look: WorldLook, files: (ModelFile | null)[]): World {
	const cast = castAll(look, files, true)
	const { geometries, draws, samples } = gather(look, files, cast)
	if (!samples.length) throw new Error("表示できる形状がありません")
	const min = between(samples, Math.min, Infinity)
	const max = between(samples, Math.max, -Infinity)
	const spawn = look.spawn === null ? null : cast.placer.jointAt(look.spawn)
	return {
		geometries,
		draws,
		min,
		max,
		missing: look.models.reduce((sum, { uses }, i) => sum + (files[i] ? 0 : uses.length), look.missing),
		outlook: outlookOf(spawn && inMeters(mirrored(spawn.world)), [min, max], samples, geometries, draws),
	}
}

export const buffersOfWorld = ({ geometries, draws }: World) => [
	...geometries.flatMap(({ positions, uvs }) => [positions.buffer, uvs.buffer]),
	...draws.map(({ places }) => places.buffer),
]

import type { ClipCurve, ModelClip } from "../../shared/types"
import { seek } from "./seek"

export interface Actor {
	path: string[]
	off: number[]
	enabled: boolean
	weights: number[]
	shapes: string[]
}

export interface Frame {
	shown: boolean[]
	weights: number[][]
}

const isSame = <T>(a: T[], b: T[]) => a.length === b.length && a.every((value, i) => value === b[i])
export const isSameFrame = (a: Frame, b: Frame) =>
	isSame(a.shown, b.shown) && a.weights.every((weights, i) => isSame(weights, b.weights[i] ?? []))

type Track = { actor: number; keys: ClipCurve["keys"] } & (
	| { kind: "object"; depth: number }
	| { kind: "renderer" }
	| { kind: "shape"; index: number }
)

export interface BoundClip {
	path: string
	length: number
	tracks: Track[]
}

function depthOf(path: string[], wanted: string[]): number {
	const below = path.slice(1)
	if (wanted.length <= below.length && wanted.every((name, i) => name === below[i])) return wanted.length
	for (let skip = 0; skip < wanted.length; skip++) {
		const rest = wanted.slice(skip)
		if (rest.length <= path.length && rest.every((name, i) => name === path[i])) return rest.length - 1
	}
	return -1
}

function tracksOf({ path, target, name, keys }: ClipCurve, actors: Actor[]): Track[] {
	const wanted = path ? path.split("/") : []
	return actors.flatMap((actor, i): Track[] => {
		const depth = depthOf(actor.path, wanted)
		if (depth < 0) return []
		if (target === "object") return [{ actor: i, keys, kind: "object", depth }]
		if (depth !== actor.path.length - 1) return []
		if (target === "renderer") return [{ actor: i, keys, kind: "renderer" }]
		const index = actor.shapes.indexOf(name)
		return index < 0 ? [] : [{ actor: i, keys, kind: "shape", index }]
	})
}

export const bindClips = (clips: ModelClip[], actors: Actor[]): BoundClip[] =>
	clips
		.map(({ path, length, curves }) => ({ path, length, tracks: curves.flatMap((c) => tracksOf(c, actors)) }))
		.filter(({ tracks }) => tracks.length)

export function valueAt(keys: ClipCurve["keys"], time: number): number {
	const at = seek(keys.length / 4, (i) => keys[i * 4]!, time) * 4
	const [start, from, , out] = keys.slice(at, at + 4) as [number, number, number | null, number | null]
	if (at + 4 >= keys.length || time <= start) return from
	const [end, to, into] = keys.slice(at + 4, at + 7) as [number, number, number | null]
	if (out === null || into === null) return from
	const span = end - start
	const t = (time - start) / span
	const [t2, t3] = [t * t, t * t * t]
	return (
		(2 * t3 - 3 * t2 + 1) * from +
		(t3 - 2 * t2 + t) * span * out +
		(-2 * t3 + 3 * t2) * to +
		(t3 - t2) * span * into
	)
}

export interface Posed {
	off: Set<number>[]
	enabled: boolean[]
	weights: number[][]
}

export function poseOf(actors: Actor[], clip?: BoundClip, time = 0): Posed {
	const off = actors.map((actor) => new Set(actor.off))
	const enabled = actors.map((actor) => actor.enabled)
	const weights = actors.map((actor) => [...actor.weights])
	for (const track of clip?.tracks ?? []) {
		const value = valueAt(track.keys, time)
		if (track.kind === "shape") weights[track.actor]![track.index] = value
		else if (track.kind === "renderer") enabled[track.actor] = value >= 0.5
		else if (value >= 0.5) off[track.actor]!.delete(track.depth)
		else off[track.actor]!.add(track.depth)
	}
	return { off, enabled, weights }
}

export const frameOf = ({ off, enabled, weights }: Posed): Frame => ({
	shown: enabled.map((on, i) => on && !off[i]!.size),
	weights,
})

export interface Edits {
	shown: Map<string, boolean>
	weights: Map<string, Map<string, number>>
}

export const newEdits = (): Edits => ({ shown: new Map(), weights: new Map() })
export const actorKey = (actor: Actor) => actor.path.join("/")

export function adjust({ shown, weights }: Frame, actors: Actor[], edits: Edits): Frame {
	const keys = actors.map(actorKey)
	return {
		shown: shown.map((on, i) => edits.shown.get(keys[i]!) ?? on),
		weights: weights.map((list, i) => {
			const own = edits.weights.get(keys[i]!)
			return own ? list.map((weight, k) => own.get(actors[i]!.shapes[k]!) ?? weight) : list
		}),
	}
}

import type { Move } from "../../shared/types"
import { mixIds, type Reference } from "../../shared/unity-yaml"
import { liftComponent, type Component } from "./modular/components"
import { countOf } from "./modular/fields"
import type { Declaration } from "./parameters"
import type { LookLimits } from "./prefab-limits"
import type { Frame } from "./transforms"

export const MAX_COMPONENTS = 4096
const MAPS = ["shown", "materials", "names", "weights", "gone", "moves", "swaps"] as const

export interface Piece {
	model: string
	key: bigint
	parents: bigint[]
	base: bigint
	renderer?: bigint
	filter?: bigint
	mesh?: bigint
	node?: bigint
	bones?: bigint[]
}

export interface PrefabScene {
	shown: Map<bigint, boolean>
	materials: Map<bigint, (string | undefined)[]>
	names: Map<bigint, string>
	weights: Map<bigint, (number | undefined)[]>
	gone: Map<bigint, boolean>
	frames: Map<bigint, Frame>
	moves: Map<bigint, Move>
	swaps: Map<bigint, Reference>
	pieces: Piece[]
	declarations: Declaration[]
	components: Component[]
	list?: string
	spawns: bigint[]
	missing: number
}

export const emptyScene = (): PrefabScene => ({
	shown: new Map(),
	materials: new Map(),
	names: new Map(),
	weights: new Map(),
	gone: new Map(),
	frames: new Map(),
	moves: new Map(),
	swaps: new Map(),
	pieces: [],
	declarations: [],
	components: [],
	spawns: [],
	missing: 0,
})

type Maps = Pick<PrefabScene, (typeof MAPS)[number]>

const eachMap = (scene: PrefabScene, change: <T>(map: Map<bigint, T>) => Map<bigint, T>) =>
	Object.fromEntries(MAPS.map((key) => [key, change<unknown>(scene[key])])) as unknown as Maps

export const copyScene = (scene: PrefabScene): PrefabScene => ({ ...scene, ...eachMap(scene, (map) => new Map(map)) })

export function liftScene(
	scene: PrefabScene,
	instance: bigint,
	parents: bigint[],
	father: bigint,
	resolve: (id: bigint) => bigint,
): PrefabScene {
	const up = (id: bigint) => mixIds(id, instance)
	const below = (id: bigint) => (id ? up(id) : father)
	return {
		...eachMap(scene, (map) => new Map([...map].map(([id, value]) => [up(id), value]))),
		frames: new Map(
			[...scene.frames].map(([id, frame]) => [
				up(id),
				{ object: up(frame.object), father: below(frame.father), move: frame.move },
			]),
		),
		declarations: scene.declarations.map((d) => ({ ...d, parents: [...d.parents.map(up), ...parents] })),
		components: scene.components.map((component) => liftComponent(component, up, resolve)),
		list: scene.list,
		spawns: scene.spawns.map(up),
		missing: scene.missing,
		pieces: scene.pieces.map((piece) => ({
			...piece,
			key: up(piece.key),
			parents: [...piece.parents.map(up), ...parents],
			base: below(piece.base),
			renderer: piece.renderer === undefined ? undefined : up(piece.renderer),
			filter: piece.filter === undefined ? undefined : up(piece.filter),
			node: piece.node === undefined ? undefined : up(piece.node),
			bones: piece.bones?.map((id) => (id ? up(id) : id)),
		})),
	}
}

function addAll<T>(into: Map<bigint, T>, from: Map<bigint, T>) {
	for (const [id, value] of from) into.set(id, value)
}

export function mergeScene(into: PrefabScene, from: PrefabScene, { pieces }: LookLimits) {
	for (const key of MAPS) addAll<unknown>(into[key], from[key])
	addAll(into.frames, from.frames)
	for (const declaration of from.declarations) into.declarations.push(declaration)
	into.components.push(...from.components.slice(0, MAX_COMPONENTS - into.components.length))
	into.list ??= from.list
	into.spawns.push(...from.spawns)
	into.missing += from.missing
	const room = pieces - into.pieces.length
	into.missing += Math.max(from.pieces.length - room, 0)
	into.pieces.push(...from.pieces.slice(0, room))
}

export const isFull = (scene: PrefabScene, { pieces, entries }: LookLimits) =>
	scene.pieces.length >= pieces ||
	MAPS.reduce((sum, key) => sum + scene[key].size, scene.frames.size) +
		scene.declarations.length +
		scene.components.reduce((sum, { fields }) => sum + countOf(fields), 0) >=
		entries

export const isBare = (scene: PrefabScene) =>
	!scene.pieces.length &&
	!scene.declarations.length &&
	!scene.components.length &&
	!scene.spawns.length &&
	!scene.list &&
	!scene.missing

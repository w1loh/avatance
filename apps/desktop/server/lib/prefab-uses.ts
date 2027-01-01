import type { Move } from "../../shared/types"
import { mixIds, type Reference } from "../../shared/unity-yaml"
import { MAX_ENTRIES, type PrefabScene } from "./prefab-scene"

export interface ModelUse {
	model: string
	mesh: string | null
	path: string[]
	off: number[]
	enabled: boolean
	hidden: string[]
	gone: boolean
	goneParts: string[]
	materials: Record<string, (string | undefined)[]>
	weights: Record<string, (number | undefined)[]>
	key: string
	base: bigint
	node: bigint
	bones: bigint[]
	moves: Record<string, Move>
	swaps: Record<string, Reference>
}

export const isGone = ({ gone }: PrefabScene, ids: (bigint | undefined)[]) =>
	ids.some((id) => id !== undefined && gone.get(id))

export function usesOf(scene: PrefabScene): ModelUse[] {
	const { shown, materials, names, weights, gone, moves, swaps, frames, pieces } = scene
	const visible = (id: bigint) => shown.get(id) !== false
	const own = new Set(pieces.flatMap((p) => [p.renderer, p.filter, ...p.parents]))
	const inherited = <T>(map: Map<bigint, T>) => [...map].filter(([id]) => !own.has(id))
	const share = Math.floor(MAX_ENTRIES / Math.max(pieces.filter((p) => p.mesh === undefined).length, 1))
	const hidden = inherited(shown)
		.flatMap(([id, on]) => (on ? [] : [id]))
		.slice(0, share)
	const goneParts = inherited(gone)
		.flatMap(([id, on]) => (on ? [id] : []))
		.slice(0, share)
	const changed = { materials: inherited(materials).slice(0, share), weights: inherited(weights).slice(0, share) }
	const moved = [...moves].filter(([id]) => !frames.has(id)).slice(0, share)
	const swapped = inherited(swaps).slice(0, share)
	return pieces.map(({ model, key, base, parents, renderer, filter, mesh, node = 0n, bones = [] }) => {
		const above = parents.toReversed()
		const place = {
			key: String(key),
			base,
			node,
			bones,
			path: above.map((id) => names.get(id) ?? ""),
			off: above.flatMap((id, depth) => (visible(id) ? [] : [depth])),
			enabled: renderer === undefined || visible(renderer),
			gone: isGone(scene, [renderer, ...parents]),
		}
		if (mesh !== undefined && renderer !== undefined) {
			const swap = swaps.get(renderer) ?? swaps.get(filter ?? 0n)
			const id = String(swap?.id ?? mesh)
			return {
				...place,
				model: swap ? (swap.guid ?? "") : model,
				moves: {},
				swaps: {},
				mesh: id,
				hidden: [],
				goneParts: [],
				materials: { [id]: materials.get(renderer) ?? [] },
				weights: { [id]: weights.get(renderer) ?? [] },
			}
		}
		const inner = (id: bigint) => String(mixIds(id, key))
		const within = <T>(entries: [bigint, T][]) =>
			Object.fromEntries(entries.map(([id, value]) => [inner(id), value]))
		return {
			...place,
			model,
			moves: within(moved),
			swaps: within(swapped),
			mesh: null,
			hidden: hidden.map(inner),
			goneParts: goneParts.map(inner),
			materials: within(changed.materials),
			weights: within(changed.weights),
		}
	})
}

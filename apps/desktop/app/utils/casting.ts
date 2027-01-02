import type { MeshSwap, PrefabModel, PrefabUse } from "../../shared/types"
import type { Actor } from "./clip"
import type { FileMesh, ModelFile } from "./model-file"
import { newFinder, unityId } from "./unity-id"

const RENDERERS = ["SkinnedMeshRenderer", "MeshRenderer", "MeshFilter"] as const
const MAX_PLACES = 32

interface Identity {
	name: string | null
	below: string[]
	mesh: string
	objects: string[]
	renderers: string[]
}

export const meshIdOf = ({ id, path }: FileMesh, ids: Record<string, string>) =>
	id ?? ids[`43:${path.at(-1)!}`] ?? unityId("Mesh", path.at(-1)!)

function identify(mesh: FileMesh, { collapsed, named }: ModelFile, ids: Record<string, string>): Identity {
	const { path } = mesh
	const below = collapsed ? path.slice(1) : path
	const idOf = newFinder(ids)
	return {
		name: named ? path.at(-1)! : null,
		below,
		mesh: meshIdOf(mesh, ids),
		objects: Array.from({ length: below.length + 1 }, (_, depth) => idOf("GameObject", below.slice(0, depth))),
		renderers: RENDERERS.map((type) => idOf(type, below)),
	}
}

const isMeant = ({ name, mesh }: Identity, use: PrefabUse) =>
	use.mesh === null || (name === null ? use.mesh === mesh : use.path.at(-1) === name)

export interface Casting {
	mesh: FileMesh
	slots: (number | null)[]
	actor: Actor
	copies: number
	use: PrefabUse | null
	swap?: MeshSwap
}

function castOf(mesh: FileMesh, use: PrefabUse, identity: Identity): Casting | null {
	const shapes = mesh.shapes.map((shape) => shape.name)
	const { below, objects, renderers } = identity
	const id = use.mesh ?? renderers.find((r) => use.materials[r] ?? use.weights[r]) ?? ""
	if (!isMeant(identity, use)) return null
	const root = use.path.length ? use.path : [""]
	const hidden = objects.flatMap((o, depth) => (use.hidden.includes(o) ? [root.length - 1 + depth] : []))
	const weights = use.weights[id] ?? []
	return {
		mesh,
		use,
		swap: renderers.map((r) => use.swaps[r]).find(Boolean),
		slots: use.materials[id] ?? [],
		copies: use.gone || [...objects, ...renderers].some((o) => use.goneParts.includes(o)) ? 0 : 1,
		actor: {
			path: use.mesh === null ? [...root, ...below] : root,
			off: [...use.off, ...hidden],
			enabled: use.enabled && !renderers.some((r) => use.hidden.includes(r)),
			weights: Array.from({ length: Math.max(shapes.length, weights.length) }, (_, i) => weights[i] ?? 0),
			shapes,
		},
	}
}

const plain = (mesh: FileMesh): Casting => ({
	mesh,
	use: null,
	slots: [],
	copies: 1,
	actor: {
		path: ["", ...mesh.path],
		off: [],
		enabled: true,
		weights: mesh.shapes.map(() => 0),
		shapes: mesh.shapes.map((shape) => shape.name),
	},
})

const isSeen = ({ actor }: Casting) => actor.enabled && !actor.off.length

function gathered(casts: Casting[], placeOf: (use: PrefabUse) => string, limit: number): Casting[] {
	if (casts.length < 2) return casts
	const groups = new Map<string, Casting[]>()
	for (const cast of casts) {
		const place = `${cast.swap?.model}:${cast.swap?.mesh}:${placeOf(cast.use!)}`
		const group = groups.get(place) ?? (groups.size < limit ? [] : groups.values().next().value!)
		if (!group.length) groups.set(place, group)
		group.push(cast)
	}
	return [...groups.values()].map((group) => ({
		...(group.find(isSeen) ?? group[0]!),
		copies: group.reduce((sum, { copies }) => sum + copies, 0),
	}))
}

export function castIn(
	file: ModelFile,
	{ ids, uses }: PrefabModel,
	placeOf: (use: PrefabUse) => string,
	limit = MAX_PLACES,
): { casts: Casting[]; unread: number } {
	const { meshes } = file
	if (!uses.length) return { casts: [], unread: 0 }
	const identities = meshes.map((mesh) => identify(mesh, file, ids))
	const strays = uses.filter((use) => !identities.some((identity) => isMeant(identity, use)))
	if (strays.length === uses.length) return { casts: meshes.map(plain), unread: 0 }
	const casts = meshes.flatMap((mesh, i) =>
		gathered(
			uses.flatMap((use) => castOf(mesh, use, identities[i]!) ?? []),
			placeOf,
			limit,
		),
	)
	return { casts, unread: strays.filter((use) => !use.gone).length }
}

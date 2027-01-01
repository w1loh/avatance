import type { PrefabLook, PrefabModel, PrefabUse } from "../../shared/types"
import { bindClips, frameOf, type Actor, type BoundClip } from "./clip"
import { matchLooks, type Look } from "./looks"
import { addBones, addMesh, finish, newBuilder, trianglesOf, type Model } from "./mesh"
import { openModel, type FileMesh, type ModelFile } from "./model-file"
import { statOf, type MeshStat } from "./stats"
import { xxhash64 } from "./xxhash"

const ROOT = "//RootNode"
const MASK = (1n << 63n) - 1n
const TYPES = { GameObject: 1, MeshRenderer: 23, Mesh: 43, SkinnedMeshRenderer: 137 }
const RENDERERS = ["SkinnedMeshRenderer", "MeshRenderer"] as const

export const unityId = (type: keyof typeof TYPES, path: string) => String(xxhash64(`Type:${type}->${path}0`) & MASK)

interface Identity {
	name: string | null
	below: string[]
	mesh: string
	objects: string[]
	renderers: string[]
}

function identify({ path }: FileMesh, { collapsed, named }: ModelFile, ids: Record<string, string>): Identity {
	const below = collapsed ? path.slice(1) : path
	const at = (depth: number) => [`${ROOT}/root`, ...below.slice(0, depth)].join("/")
	const known = (type: keyof typeof TYPES, name: string) => ids[`${TYPES[type]}:${name}`]
	const nameAt = (depth: number) => (depth ? below[depth - 1]! : ROOT)
	return {
		name: named ? path.at(-1)! : null,
		below,
		mesh: known("Mesh", path.at(-1)!) ?? unityId("Mesh", path.at(-1)!),
		objects: Array.from(
			{ length: below.length + 1 },
			(_, depth) => known("GameObject", nameAt(depth)) ?? unityId("GameObject", at(depth)),
		),
		renderers: RENDERERS.map(
			(type) => known(type, nameAt(below.length)) ?? unityId(type, `${at(below.length)}/${type}`),
		),
	}
}

const isMeant = ({ name, mesh }: Identity, use: PrefabUse) =>
	use.mesh === null || (name === null ? use.mesh === mesh : use.path.at(-1) === name)

interface Casting {
	mesh: FileMesh
	slots: (number | null)[]
	actor: Actor
	copies: number
}

function castOf(mesh: FileMesh, use: PrefabUse, identity: Identity): Casting | null {
	const shapes = mesh.shapes.map((shape) => shape.name)
	const { below, objects, renderers } = identity
	const id = use.mesh ?? renderers.find((r) => use.materials[r] ?? use.weights[r]) ?? ""
	if (!isMeant(identity, use)) return null
	const root = use.path.length ? use.path : [""]
	const hidden = objects.flatMap((o, depth) => (use.hidden.includes(o) ? [root.length - 1 + depth] : []))
	return {
		mesh,
		slots: use.materials[id] ?? [],
		copies: use.gone || [...objects, ...renderers].some((o) => use.goneParts.includes(o)) ? 0 : 1,
		actor: {
			path: use.mesh === null ? [...root, ...below] : root,
			off: [...use.off, ...hidden],
			enabled: use.enabled && !renderers.some((r) => use.hidden.includes(r)),
			weights: shapes.map((_, i) => use.weights[id]?.[i] ?? 0),
			shapes,
		},
	}
}

const plain = (mesh: FileMesh): Casting => ({
	mesh,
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

function castIn(file: ModelFile, { ids, uses }: PrefabModel): { casts: Casting[]; unread: number } {
	const { meshes } = file
	const identities = meshes.map((mesh) => identify(mesh, file, ids))
	const strays = uses.filter((use) => !identities.some((identity) => isMeant(identity, use)))
	if (strays.length === uses.length) return { casts: meshes.map(plain), unread: 0 }
	const casts = meshes.flatMap((mesh, i) => {
		const casts = uses.flatMap((use) => castOf(mesh, use, identities[i]!) ?? [])
		const seen = casts.find(({ actor }) => actor.enabled && !actor.off.length)
		const cast = seen ?? casts[0]
		return cast ? { ...cast, copies: casts.reduce((n, c) => n + c.copies, 0) } : []
	})
	return { casts, unread: strays.filter((use) => !use.gone).length }
}

export interface PrefabScene {
	model: Model
	looks: [string, Look][]
	actors: Actor[]
	clips: BoundClip[]
	stats: MeshStat[]
	unread: number
}

export function readPrefabScene(look: PrefabLook, files: Uint8Array[]): PrefabScene {
	const { models, materials } = look
	const out = newBuilder()
	const looks = new Map<string, Look>()
	const actors: Actor[] = []
	const stats: MeshStat[] = []
	let unread = 0
	const guessed = new Map<string, number>()
	const guess = (name: string) => {
		const index = guessed.get(name) ?? materials.findIndex((m) => m === matchLooks([name], materials).get(name))
		guessed.set(name, index)
		return index
	}
	models.forEach((model, i) => {
		const file = openModel(files[i]!)
		const size = file.unit * model.scale
		const bones = addBones(out, file.bones, size)
		const found = castIn(file, model)
		unread += found.unread
		for (const { mesh, slots, actor, copies } of found.casts) {
			const names = mesh.materials.map((name, at) => {
				const index = slots[mesh.order.indexOf(at)] ?? model.remap[name] ?? guess(name)
				const found = materials[index]
				const part = found ? `look:${index}` : `name:${name}`
				if (found) looks.set(part, found)
				return part
			})
			addMesh(out, mesh, names, bones, size)
			actors.push(actor)
			stats.push(statOf(mesh, trianglesOf(out), slots.length, copies))
		}
	})
	if (!frameOf(actors).shown.some(Boolean))
		for (const actor of actors) Object.assign(actor, { off: [], enabled: true })
	return {
		model: finish(out, frameOf(actors).shown),
		looks: [...looks],
		actors,
		clips: bindClips(look.clips, actors),
		stats,
		unread,
	}
}

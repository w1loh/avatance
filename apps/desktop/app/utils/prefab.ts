import type { MeshSwap, PrefabLook, PrefabModel, PrefabUse } from "../../shared/types"
import { bindClips, frameOf, type Actor, type BoundClip } from "./clip"
import { crc32 } from "./crc32"
import { matchLooks, type Look } from "./looks"
import { addBones, addMesh, finish, newBuilder, trianglesOf, type Model } from "./mesh"
import { openModel, type FileMesh, type ModelFile } from "./model-file"
import { newPlacer, pathsOf, type Anchor, type Placer } from "./placing"
import { seatIn, settle, type Seating } from "./seating"
import { statOf, type MeshStat } from "./stats"
import { newFinder, unityId } from "./unity-id"

const RENDERERS = ["SkinnedMeshRenderer", "MeshRenderer", "MeshFilter"] as const
const NO_MESH = ""

interface Identity {
	name: string | null
	below: string[]
	mesh: string
	objects: string[]
	renderers: string[]
}

function identify({ id, path }: FileMesh, { collapsed, named }: ModelFile, ids: Record<string, string>): Identity {
	const below = collapsed ? path.slice(1) : path
	const idOf = newFinder(ids)
	return {
		name: named ? path.at(-1)! : null,
		below,
		mesh: id ?? ids[`43:${path.at(-1)!}`] ?? unityId("Mesh", path.at(-1)!),
		objects: Array.from({ length: below.length + 1 }, (_, depth) => idOf("GameObject", below.slice(0, depth))),
		renderers: RENDERERS.map((type) => idOf(type, below)),
	}
}

const isMeant = ({ name, mesh }: Identity, use: PrefabUse) =>
	use.mesh === null || (name === null ? use.mesh === mesh : use.path.at(-1) === name)

interface Casting {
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

function castIn(file: ModelFile, { ids, uses }: PrefabModel): { casts: Casting[]; unread: number } {
	const { meshes } = file
	if (!uses.length) return { casts: [], unread: 0 }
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

function seatsOf(placer: Placer, { mesh, use }: Casting, model: PrefabModel, file: ModelFile): Map<number, Anchor> {
	const seats = new Map<number, Anchor>()
	const put = (bone: number, anchor: Anchor | null | undefined) => {
		if (anchor && bone >= 0 && !seats.has(bone)) seats.set(bone, anchor)
	}
	if (!use) return seats
	if (use.mesh === null) {
		for (const [bone, anchor] of placer.bonesIn(use, model, file).entries()) put(bone, anchor)
		return seats
	}
	const joints = use.bones.map((joint) => placer.jointAt(joint))
	if (!mesh.skin || !use.bones.length) put(mesh.node, use.node === null ? null : placer.jointAt(use.node))
	if (mesh.id !== undefined) {
		for (const [i, anchor] of joints.entries()) put(mesh.node + 1 + i, anchor)
		return seats
	}
	const byName = new Map(joints.toReversed().flatMap((anchor) => (anchor ? [[anchor.name, anchor]] : [])))
	for (const [bone, { name }] of file.bones.entries()) put(bone, byName.get(name))
	return seats
}

function swappedSeats(placer: Placer, { mesh, use }: Casting, model: PrefabModel, file: ModelFile, to: ModelFile) {
	const paths = pathsOf(file)
	const anchors = placer.bonesIn(use!, model, file)
	const byHash = new Map(paths.map((path, i) => [crc32(path.join("/")), anchors[i]!]))
	const seats = new Map<number, Anchor>()
	for (const [bone, { hash }] of to.bones.entries()) {
		const anchor = hash === undefined ? undefined : byHash.get(hash)
		if (anchor) seats.set(bone, anchor)
	}
	return { seats, own: anchors[mesh.node] }
}

export interface PrefabScene {
	model: Model
	looks: [string, Look][]
	actors: Actor[]
	clips: BoundClip[]
	stats: MeshStat[]
	unread: number
}

interface Role extends Casting {
	model: number
	seating: Seating
}

function castAll(
	look: PrefabLook,
	files: (ModelFile | null)[],
): { roles: Role[]; seatings: Seating[][]; unread: number } {
	const placer = newPlacer(look, files)
	const seatings: Seating[][] = look.models.map(() => [])
	const roles: Role[] = []
	let unread = 0
	for (const [i, model] of look.models.entries()) {
		const file = files[i]
		if (!file) {
			unread += model.uses.filter((use) => !use.gone).length
			continue
		}
		const found = castIn(file, model)
		unread += found.unread
		for (const cast of found.casts) {
			if (!cast.swap) {
				const seating = seatIn(seatings[i]!, seatsOf(placer, cast, model, file), cast.mesh.id === undefined)
				roles.push({ ...cast, model: i, seating })
				continue
			}
			const { model: target, mesh: id } = cast.swap
			const to = target === null ? null : files[target]
			const mesh = to?.meshes.find((m) => (m.id ?? "") === id)
			if (!to || !mesh) {
				if (id !== NO_MESH) unread += cast.copies
				continue
			}
			const { seats, own } = swappedSeats(placer, cast, model, file, to)
			if (!mesh.skin && own) seats.set(mesh.node, own)
			const shapes = mesh.shapes.map((shape) => shape.name)
			const seating = seatIn(seatings[target!]!, seats, false)
			roles.push({ ...cast, mesh, actor: { ...cast.actor, shapes }, model: target!, seating })
		}
	}
	return { roles, seatings, unread }
}

function tryOpen(data: Uint8Array): ModelFile | Error {
	try {
		return openModel(data)
	} catch (error) {
		return error instanceof Error ? error : new Error(String(error))
	}
}

export function readPrefabScene(look: PrefabLook, data: Uint8Array[]): PrefabScene {
	const { models, materials } = look
	const opened = data.map(tryOpen)
	const files = opened.map((file) => (file instanceof Error ? null : file))
	const broken = opened.find((file) => file instanceof Error)
	if (broken && !files.some(Boolean)) throw broken
	const { roles, seatings, unread } = castAll(look, files)
	const out = newBuilder()
	const looks = new Map<string, Look>()
	const guessed = new Map<string, number>()
	const guess = (name: string) => {
		const index = guessed.get(name) ?? materials.findIndex((m) => m === matchLooks([name], materials).get(name))
		guessed.set(name, index)
		return index
	}
	const sizes = files.map((file, i) => (file?.unit ?? 1) * models[i]!.scale)
	const settled = new Map(
		seatings.flatMap((sets, i) =>
			sets.map((seating) => {
				const { bones, moves } = settle(files[i]!, sizes[i]!, seating)
				return [seating, { base: addBones(out, bones), moves }]
			}),
		),
	)
	const stats = roles.map(({ mesh, slots, copies, model, seating }) => {
		const names = mesh.materials.map((name, at) => {
			const index = slots[mesh.order.indexOf(at)] ?? models[model]!.remap[name] ?? guess(name)
			const found = materials[index]
			const part = found ? `look:${index}` : `name:${name}`
			if (found) looks.set(part, found)
			return part
		})
		const { base, moves } = settled.get(seating)!
		addMesh(out, mesh, names, base, sizes[model], moves)
		return statOf(mesh, trianglesOf(out), slots.length, copies)
	})
	const actors = roles.map(({ actor }) => actor)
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

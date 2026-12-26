import type { LookMaterial, PrefabLook, PrefabModel, PrefabUse } from "../../shared/types"
import { bindClips, frameOf, type Actor, type BoundClip } from "./clip"
import { openFbx, type Fbx, type FbxMesh } from "./fbx"
import { matchLooks } from "./looks"
import { addBones, addMesh, finish, newBuilder, type Model } from "./mesh"
import type { Look } from "./viewer"
import { xxhash64 } from "./xxhash"

const ROOT = "//RootNode"
const MASK = (1n << 63n) - 1n
const TYPES = { GameObject: 1, MeshRenderer: 23, Mesh: 43, SkinnedMeshRenderer: 137 }
const RENDERERS = ["SkinnedMeshRenderer", "MeshRenderer"] as const

export const unityId = (type: keyof typeof TYPES, path: string) => String(xxhash64(`Type:${type}->${path}0`) & MASK)

interface Identity {
	below: string[]
	mesh: string
	objects: string[]
	renderers: string[]
}

function identify({ path }: FbxMesh, collapsed: boolean, ids: Record<string, string>): Identity {
	const below = collapsed ? path.slice(1) : path
	const at = (depth: number) => [`${ROOT}/root`, ...below.slice(0, depth)].join("/")
	const known = (type: keyof typeof TYPES, name: string) => ids[`${TYPES[type]}:${name}`]
	const nameAt = (depth: number) => (depth ? below[depth - 1]! : ROOT)
	return {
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

interface Role {
	mesh: FbxMesh
	slots: (number | null)[]
	actor: Actor
}

function roleOf(mesh: FbxMesh, use: PrefabUse, identity: Identity): Role | null {
	const shapes = mesh.shapes.map((shape) => shape.name)
	const { below, objects, renderers } = identity
	const id = use.mesh ?? renderers.find((r) => use.materials[r] ?? use.weights[r]) ?? ""
	if (use.mesh !== null && use.mesh !== identity.mesh) return null
	const inner = use.mesh === null ? below : []
	const root = use.path.length ? use.path : [""]
	const hidden =
		inner.length || use.mesh === null ? objects.flatMap((o, i) => (use.hidden.includes(o) ? [i] : [])) : []
	return {
		mesh,
		slots: use.materials[id] ?? [],
		actor: {
			path: [...root, ...inner],
			off: [...use.off, ...hidden.map((depth) => root.length - 1 + depth)],
			enabled: use.enabled && !renderers.some((r) => use.hidden.includes(r)),
			weights: shapes.map((_, i) => use.weights[id]?.[i] ?? 0),
			shapes,
		},
	}
}

const plain = (mesh: FbxMesh): Role => ({
	mesh,
	slots: [],
	actor: {
		path: ["", ...mesh.path],
		off: [],
		enabled: true,
		weights: mesh.shapes.map(() => 0),
		shapes: mesh.shapes.map((shape) => shape.name),
	},
})

function rolesIn({ meshes, collapsed }: Fbx, { ids, uses }: PrefabModel): Role[] {
	const identities = meshes.map((mesh) => identify(mesh, collapsed, ids))
	const known = new Set(identities.map((i) => i.mesh))
	if (uses.every((use) => use.mesh !== null && !known.has(use.mesh))) return meshes.map(plain)
	return meshes.flatMap((mesh, i) => {
		const roles = uses.flatMap((use) => roleOf(mesh, use, identities[i]!) ?? [])
		const seen = roles.find(({ actor }) => actor.enabled && !actor.off.length)
		return seen ?? roles[0] ?? []
	})
}

export interface PrefabScene {
	model: Model
	looks: [string, Look][]
	actors: Actor[]
	clips: BoundClip[]
}

export function readPrefabScene(look: PrefabLook, files: Uint8Array[]): PrefabScene {
	const { models, materials } = look
	const out = newBuilder()
	const looks = new Map<string, Look>()
	const actors: Actor[] = []
	const guessed = new Map<string, LookMaterial | undefined>()
	const guess = (name: string) => {
		if (!guessed.has(name)) guessed.set(name, matchLooks([name], materials).get(name) as LookMaterial | undefined)
		return guessed.get(name)
	}
	models.forEach((model, i) => {
		const fbx = openFbx(files[i]!)
		const size = fbx.unit * model.scale
		const bones = addBones(out, fbx.bones, size)
		for (const { mesh, slots, actor } of rolesIn(fbx, model)) {
			const names = mesh.materials.map((name, at) => {
				const index = slots[mesh.order.indexOf(at)] ?? model.remap[name] ?? null
				const found = index === null ? guess(name) : materials[index]
				const part = found ? `look:${materials.indexOf(found)}` : `name:${name}`
				if (found) looks.set(part, found)
				return part
			})
			addMesh(out, mesh, names, bones, size)
			actors.push(actor)
		}
	})
	if (!frameOf(actors).shown.some(Boolean))
		for (const actor of actors) Object.assign(actor, { off: [], enabled: true })
	return {
		model: finish(out, frameOf(actors).shown),
		looks: [...looks],
		actors,
		clips: bindClips(look.clips, actors),
	}
}

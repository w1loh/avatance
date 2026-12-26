import type { LookMaterial, PrefabLook, PrefabModel, PrefabUse } from "../../shared/types"
import { addMesh, finish, newBuilder, openFbx, type Fbx, type FbxMesh, type Model } from "./fbx"
import { matchLooks } from "./looks"
import { scaling } from "./matrix"
import type { Look } from "./viewer"
import { xxhash64 } from "./xxhash"

const ROOT = "//RootNode"
const MASK = (1n << 63n) - 1n
const TYPES = { GameObject: 1, MeshRenderer: 23, Mesh: 43, SkinnedMeshRenderer: 137 }
const RENDERERS = ["SkinnedMeshRenderer", "MeshRenderer"] as const

export const unityId = (type: keyof typeof TYPES, path: string) => String(xxhash64(`Type:${type}->${path}0`) & MASK)

interface Identity {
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

type Slots = (number | null | undefined)[]

function slotsFor(use: PrefabUse, identity: Identity): Slots | null {
	if (use.mesh !== null) return use.mesh === identity.mesh ? (use.materials[use.mesh] ?? []) : null
	const { objects, renderers } = identity
	if ([...objects, ...renderers].some((id) => use.hidden.includes(id))) return null
	return use.materials[renderers.find((id) => use.materials[id]) ?? ""] ?? []
}

function chosenMeshes({ meshes, collapsed }: Fbx, { ids, uses }: PrefabModel): [FbxMesh, Slots][] {
	const identities = meshes.map((mesh) => identify(mesh, collapsed, ids))
	const known = new Set(identities.map((i) => i.mesh))
	if (uses.every((use) => use.mesh !== null && !known.has(use.mesh))) return meshes.map((mesh) => [mesh, []])
	return meshes.flatMap((mesh, i): [FbxMesh, Slots][] => {
		for (const use of uses) {
			const slots = slotsFor(use, identities[i]!)
			if (slots) return [[mesh, slots]]
		}
		return []
	})
}

export interface PrefabScene {
	model: Model
	looks: [string, Look][]
}

const unhide = (model: PrefabModel) => ({ ...model, uses: model.uses.map((use) => ({ ...use, hidden: [] })) })

export function readPrefabScene(look: PrefabLook, files: Uint8Array[]): PrefabScene {
	const { models, materials } = look
	const out = newBuilder()
	const looks = new Map<string, Look>()
	const guessed = new Map<string, LookMaterial | undefined>()
	const guess = (name: string) => {
		if (!guessed.has(name)) guessed.set(name, matchLooks([name], materials).get(name) as LookMaterial | undefined)
		return guessed.get(name)
	}
	models.forEach((model, i) => {
		const fbx = openFbx(files[i]!)
		const size = fbx.unit * model.scale
		for (const [mesh, slots] of chosenMeshes(fbx, model)) {
			const names = mesh.materials.map((name, at) => {
				const index = slots[mesh.order.indexOf(at)] ?? model.remap[name] ?? null
				const found = index === null ? guess(name) : materials[index]
				const part = found ? `look:${materials.indexOf(found)}` : `name:${name}`
				if (found) looks.set(part, found)
				return part
			})
			addMesh(out, mesh, names, scaling([size, size, size]))
		}
	})
	if (!out.parts.size && models.some((m) => m.uses.some((use) => use.hidden.length)))
		return readPrefabScene({ ...look, models: models.map(unhide) }, files)
	return { model: finish(out), looks: [...looks] }
}

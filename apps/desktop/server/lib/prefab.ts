import { scalar } from "../../shared/unity-clip"
import { assignedList, declarationOf, reassignedList, type Declaration } from "./parameters"
import { blocks, list, mixIds, off, reference, REFERENCE, toId, type Block, type Reference } from "./unity-yaml"

const MAX_DEPTH = 8
const MAX_PIECES = 1024
const MAX_ENTRIES = 200_000
const MAX_PARENTS = 256
const OBJECT = "1"
const TRANSFORMS = new Set(["4", "224"])
const FILTER = "33"
const RENDERERS = new Set(["23", "137"])
const INSTANCE = "1001"
const BEHAVIOUR = "114"
const STRIPPED_TAG = "EditorOnly"

export interface Piece {
	model: string
	key: bigint
	parents: bigint[]
	renderer?: bigint
	mesh?: bigint
}

export interface PrefabScene {
	shown: Map<bigint, boolean>
	materials: Map<bigint, (string | undefined)[]>
	names: Map<bigint, string>
	weights: Map<bigint, (number | undefined)[]>
	gone: Map<bigint, boolean>
	pieces: Piece[]
	declarations: Declaration[]
	list?: string
	missing: number
}

interface Placed {
	object: bigint
	father: bigint
}

const emptyScene = (): PrefabScene => ({
	shown: new Map(),
	materials: new Map(),
	names: new Map(),
	weights: new Map(),
	gone: new Map(),
	pieces: [],
	declarations: [],
	missing: 0,
})

function put<T>(into: Map<bigint, (T | undefined)[]>, id: bigint, slot: string, value: T | undefined) {
	const slots = [...(into.get(id) ?? [])]
	slots[Number(slot)] = value
	into.set(id, slots)
}

const CHANGE = new RegExp(
	String.raw`^ *${REFERENCE}\s+propertyPath: '?(m_IsActive|m_Enabled|m_Name|m_TagString|(m_Materials|m_BlendShapeWeights)\.Array\.data\[(\d{1,4})\])'?\r?\n +value: ?([\s\S]*?)\r?\n +objectReference: ${REFERENCE}`,
)

function modify(scene: PrefabScene, body: string) {
	for (const change of body.split("- target:").slice(1)) {
		const [, target, , property, slots, slot, value, , material] = change.match(CHANGE) ?? []
		if (!target) continue
		const id = toId(target)
		if (property === "m_Name") scene.names.set(id, scalar(value!))
		else if (property === "m_TagString") scene.gone.set(id, scalar(value!) === STRIPPED_TAG)
		else if (!slots) scene.shown.set(id, value!.trim() !== "0")
		else if (slots === "m_Materials") put(scene.materials, id, slot!, material)
		else put(scene.weights, id, slot!, Number(value) || 0)
	}
	for (const key of ["m_RemovedComponents", "m_RemovedGameObjects"])
		for (const { id } of list(body, key)) {
			scene.shown.set(id, false)
			scene.gone.set(id, true)
		}
	scene.list = reassignedList(body) ?? scene.list
}

const copy = (scene: PrefabScene): PrefabScene => ({
	...scene,
	shown: new Map(scene.shown),
	materials: new Map(scene.materials),
	names: new Map(scene.names),
	weights: new Map(scene.weights),
	gone: new Map(scene.gone),
})

function lift(scene: PrefabScene, instance: bigint, parents: bigint[]): PrefabScene {
	const up = (id: bigint) => mixIds(id, instance)
	const rekey = <T>(map: Map<bigint, T>) => new Map([...map].map(([id, value]) => [up(id), value]))
	return {
		shown: rekey(scene.shown),
		materials: rekey(scene.materials),
		names: rekey(scene.names),
		weights: rekey(scene.weights),
		gone: rekey(scene.gone),
		declarations: scene.declarations.map((d) => ({ ...d, parents: [...d.parents.map(up), ...parents] })),
		list: scene.list,
		missing: scene.missing,
		pieces: scene.pieces.map((piece) => ({
			...piece,
			key: up(piece.key),
			parents: [...piece.parents.map(up), ...parents],
			renderer: piece.renderer === undefined ? undefined : up(piece.renderer),
		})),
	}
}

function merge(into: PrefabScene, from: PrefabScene) {
	for (const [id, shown] of from.shown) into.shown.set(id, shown)
	for (const [id, slots] of from.materials) into.materials.set(id, slots)
	for (const [id, name] of from.names) into.names.set(id, name)
	for (const [id, slots] of from.weights) into.weights.set(id, slots)
	for (const [id, gone] of from.gone) into.gone.set(id, gone)
	for (const declaration of from.declarations) into.declarations.push(declaration)
	into.list ??= from.list
	into.missing += from.missing
	into.pieces.push(...from.pieces.slice(0, MAX_PIECES - into.pieces.length))
}

function hierarchy(found: Block[]) {
	const transforms = new Map<bigint, Placed>()
	const byObject = new Map<bigint, bigint>()
	for (const { type, id, body } of found) {
		if (!TRANSFORMS.has(type)) continue
		const object = reference(body, "m_GameObject")?.id ?? 0n
		transforms.set(id, { object, father: reference(body, "m_Father")?.id ?? 0n })
		byObject.set(object, id)
	}
	const above = (transform: bigint) => {
		const objects = new Set<bigint>()
		for (
			let at = transforms.get(transform);
			at && !objects.has(at.object) && objects.size < MAX_PARENTS;
			at = transforms.get(at.father)
		)
			objects.add(at.object)
		return [...objects]
	}
	return { above, around: (object: bigint) => [...new Set([object, ...above(byObject.get(object) ?? 0n)])] }
}

const entries = ({ shown, materials, names, weights, gone, declarations }: PrefabScene) =>
	shown.size + materials.size + names.size + weights.size + gone.size + declarations.length

function addRenderers(
	scene: PrefabScene,
	found: Block[],
	around: (object: bigint) => bigint[],
	isModel: (guid: string) => boolean,
) {
	const filters = new Map<bigint, Reference | undefined>()
	const unread: bigint[] = []
	for (const { type, body } of found)
		if (type === FILTER) filters.set(reference(body, "m_GameObject")?.id ?? 0n, reference(body, "m_Mesh"))
	for (const { type, id, body } of found) {
		if (type === OBJECT) {
			scene.names.set(id, scalar(body.match(/^ {2}m_Name: ?(.*(?:\r?\n {4}.*)*)/m)?.[1] ?? ""))
			if (off(body, "m_IsActive")) scene.shown.set(id, false)
			if (body.includes(`m_TagString: ${STRIPPED_TAG}`)) scene.gone.set(id, true)
		}
		if (!RENDERERS.has(type)) continue
		const object = reference(body, "m_GameObject")?.id ?? 0n
		const mesh = reference(body, "m_Mesh") ?? filters.get(object)
		if (!mesh?.guid) continue
		if (!isModel(mesh.guid) || scene.pieces.length >= MAX_PIECES) {
			unread.push(object)
			continue
		}
		if (off(body, "m_Enabled")) scene.shown.set(id, false)
		scene.materials.set(
			id,
			list(body, "m_Materials").map((m) => m.guid),
		)
		const weights = body.match(/^ {2}m_BlendShapeWeights:\r?\n((?: {2}- .*\r?\n?)*)/m)?.[1] ?? ""
		scene.weights.set(
			id,
			[...weights.matchAll(/- (\S+)/g)].map(([, weight]) => Number(weight) || 0),
		)
		scene.pieces.push({ model: mesh.guid, key: 0n, parents: around(object), renderer: id, mesh: mesh.id })
	}
	scene.missing += unread.filter((object) => !around(object).some((id) => scene.gone.get(id))).length
}

function addDeclarations(scene: PrefabScene, found: Block[], around: (object: bigint) => bigint[]) {
	for (const { type, body } of found) {
		if (type !== BEHAVIOUR) continue
		scene.list ??= assignedList(body)
		const declared = declarationOf(body)
		if (declared)
			scene.declarations.push({ ...declared, parents: around(reference(body, "m_GameObject")?.id ?? 0n) })
	}
}

const isBare = (scene: PrefabScene) =>
	!scene.pieces.length && !scene.declarations.length && !scene.list && !scene.missing

export function readPrefab(
	root: string,
	textOf: (guid: string) => string | undefined,
	isModel: (guid: string) => boolean,
): PrefabScene {
	const done = new Map<string, PrefabScene>()
	const load = (guid: string, trail: string[]): PrefabScene => {
		if (isModel(guid)) return { ...emptyScene(), pieces: [{ model: guid, key: 0n, parents: [] }] }
		const text = textOf(guid)
		if (text === undefined) return { ...emptyScene(), missing: 1 }
		if (trail.includes(guid) || trail.length >= MAX_DEPTH) return emptyScene()
		const cached = done.get(guid)
		if (cached) return cached
		const found = [...blocks(text)]
		const scene = emptyScene()
		const { above, around } = hierarchy(found)
		addRenderers(scene, found, around, isModel)
		addDeclarations(scene, found, around)
		for (const { type, id, body } of found) {
			const source = type === INSTANCE ? reference(body, "m_SourcePrefab")?.guid : undefined
			if (!source) continue
			if (scene.pieces.length >= MAX_PIECES || entries(scene) >= MAX_ENTRIES) break
			const base = load(source, [...trail, guid])
			if (isBare(base)) continue
			const own = copy(base)
			modify(own, body)
			if (isModel(source))
				own.pieces = own.pieces.map((p) => ({ ...p, parents: [...own.names.keys()].slice(0, 1) }))
			merge(scene, lift(own, id, above(reference(body, "m_TransformParent")?.id ?? 0n)))
		}
		done.set(guid, scene)
		return scene
	}
	return load(root, [])
}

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
}

export const isGone = ({ gone }: PrefabScene, ids: (bigint | undefined)[]) =>
	ids.some((id) => id !== undefined && gone.get(id))

export function usesOf(scene: PrefabScene): ModelUse[] {
	const { shown, materials, names, weights, gone, pieces } = scene
	const visible = (id: bigint) => shown.get(id) !== false
	const own = new Set(pieces.flatMap((p) => [p.renderer, ...p.parents]))
	const inherited = <T>(map: Map<bigint, T>) => [...map].filter(([id]) => !own.has(id))
	const share = Math.floor(MAX_ENTRIES / Math.max(pieces.filter((p) => p.mesh === undefined).length, 1))
	const hidden = inherited(shown)
		.flatMap(([id, on]) => (on ? [] : [id]))
		.slice(0, share)
	const goneParts = inherited(gone)
		.flatMap(([id, on]) => (on ? [id] : []))
		.slice(0, share)
	const changed = { materials: inherited(materials).slice(0, share), weights: inherited(weights).slice(0, share) }
	return pieces.map(({ model, key, parents, renderer, mesh }) => {
		const above = parents.toReversed()
		const place = {
			model,
			path: above.map((id) => names.get(id) ?? ""),
			off: above.flatMap((id, depth) => (visible(id) ? [] : [depth])),
			enabled: renderer === undefined || visible(renderer),
			gone: isGone(scene, [renderer, ...parents]),
		}
		if (mesh !== undefined && renderer !== undefined) {
			const id = String(mesh)
			return {
				...place,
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
			mesh: null,
			hidden: hidden.map(inner),
			goneParts: goneParts.map(inner),
			materials: within(changed.materials),
			weights: within(changed.weights),
		}
	})
}

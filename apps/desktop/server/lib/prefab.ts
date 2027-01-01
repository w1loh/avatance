import type { Move } from "../../shared/types"
import { scalar } from "../../shared/unity-clip"
import { assignedList, declarationOf, reassignedList, type Declaration } from "./parameters"
import { framesOf, keyOf, newAliases, type Frame } from "./transforms"
import { list, mixIds, off, reference, REFERENCE, splitBlocks, toId, type Block, type Reference } from "./unity-yaml"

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
	frames: new Map(),
	moves: new Map(),
	swaps: new Map(),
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
	String.raw`^ *${REFERENCE}\s+propertyPath: '?(m_IsActive|m_Enabled|m_Name|m_TagString|m_Mesh|m_Local(?:Position|Rotation|Scale)\.[xyzw]|(m_Materials|m_BlendShapeWeights)\.Array\.data\[(\d{1,4})\])'?\r?\n +value: ?([\s\S]*?)\r?\n +objectReference: ${REFERENCE}`,
)

function modify(scene: PrefabScene, body: string) {
	for (const change of body.split("- target:").slice(1)) {
		const [, target, , property, slots, slot, value, object, material] = change.match(CHANGE) ?? []
		if (!target) continue
		const id = toId(target)
		if (property === "m_Name") scene.names.set(id, scalar(value!))
		else if (property === "m_TagString") scene.gone.set(id, scalar(value!) === STRIPPED_TAG)
		else if (property === "m_Mesh") scene.swaps.set(id, { id: toId(object!), guid: material })
		else if (keyOf(property!))
			scene.moves.set(id, { ...scene.moves.get(id), [keyOf(property!)!]: Number(value) || 0 })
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
	moves: new Map(scene.moves),
	swaps: new Map(scene.swaps),
})

function lift(scene: PrefabScene, instance: bigint, parents: bigint[], father: bigint): PrefabScene {
	const up = (id: bigint) => mixIds(id, instance)
	const rekey = <T>(map: Map<bigint, T>) => new Map([...map].map(([id, value]) => [up(id), value]))
	const below = (id: bigint) => (id ? up(id) : father)
	return {
		shown: rekey(scene.shown),
		materials: rekey(scene.materials),
		names: rekey(scene.names),
		weights: rekey(scene.weights),
		gone: rekey(scene.gone),
		moves: rekey(scene.moves),
		swaps: rekey(scene.swaps),
		frames: new Map(
			[...scene.frames].map(([id, frame]) => [
				up(id),
				{ object: up(frame.object), father: below(frame.father), move: frame.move },
			]),
		),
		declarations: scene.declarations.map((d) => ({ ...d, parents: [...d.parents.map(up), ...parents] })),
		list: scene.list,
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

function merge(into: PrefabScene, from: PrefabScene) {
	for (const [id, shown] of from.shown) into.shown.set(id, shown)
	for (const [id, slots] of from.materials) into.materials.set(id, slots)
	for (const [id, name] of from.names) into.names.set(id, name)
	for (const [id, slots] of from.weights) into.weights.set(id, slots)
	for (const [id, gone] of from.gone) into.gone.set(id, gone)
	for (const [id, frame] of from.frames) into.frames.set(id, frame)
	for (const [id, move] of from.moves) into.moves.set(id, move)
	for (const [id, mesh] of from.swaps) into.swaps.set(id, mesh)
	for (const declaration of from.declarations) into.declarations.push(declaration)
	into.list ??= from.list
	into.missing += from.missing
	const room = MAX_PIECES - into.pieces.length
	into.missing += Math.max(from.pieces.length - room, 0)
	into.pieces.push(...from.pieces.slice(0, room))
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
	return {
		above,
		transformOf: (object: bigint) => byObject.get(object),
		around: (object: bigint) => [...new Set([object, ...above(byObject.get(object) ?? 0n)])],
	}
}

const entries = ({ shown, materials, names, weights, gone, moves, declarations }: PrefabScene) =>
	shown.size + materials.size + names.size + weights.size + gone.size + moves.size + declarations.length

function addRenderers(
	scene: PrefabScene,
	found: Block[],
	{ around, transformOf }: ReturnType<typeof hierarchy>,
	resolve: (id: bigint) => bigint,
) {
	const filters = new Map<bigint, { id: bigint; mesh?: Reference }>()
	for (const { type, id, body } of found)
		if (type === FILTER)
			filters.set(reference(body, "m_GameObject")?.id ?? 0n, { id, mesh: reference(body, "m_Mesh") })
	for (const { type, id, body } of found) {
		if (type === OBJECT) {
			scene.names.set(id, scalar(body.match(/^ {2}m_Name: ?(.*(?:\r?\n {4}.*)*)/m)?.[1] ?? ""))
			if (off(body, "m_IsActive")) scene.shown.set(id, false)
			if (body.includes(`m_TagString: ${STRIPPED_TAG}`)) scene.gone.set(id, true)
		}
		if (!RENDERERS.has(type)) continue
		const object = reference(body, "m_GameObject")?.id ?? 0n
		const filter = filters.get(object)
		const mesh = reference(body, "m_Mesh") ?? filter?.mesh
		if (!mesh) continue
		if (scene.pieces.length >= MAX_PIECES) {
			scene.missing++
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
		scene.pieces.push({
			model: mesh.guid ?? "",
			key: 0n,
			base: 0n,
			parents: around(object),
			renderer: id,
			filter: filter?.id,
			mesh: mesh.id,
			node: transformOf(object),
			bones: list(body, "m_Bones").map((bone) => resolve(bone.id)),
		})
	}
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
		if (isModel(guid)) return { ...emptyScene(), pieces: [{ model: guid, key: 0n, base: 0n, parents: [] }] }
		const text = textOf(guid)
		if (text === undefined) return { ...emptyScene(), missing: 1 }
		if (trail.includes(guid) || trail.length >= MAX_DEPTH) return emptyScene()
		const cached = done.get(guid)
		if (cached) return cached
		const all = splitBlocks(text)
		const found = all.filter((block) => !block.stripped)
		const resolve = newAliases(all)
		const scene = emptyScene()
		const tree = hierarchy(found)
		for (const [id, frame] of framesOf(found)) scene.frames.set(id, { ...frame, father: resolve(frame.father) })
		addRenderers(scene, found, tree, resolve)
		addDeclarations(scene, found, tree.around)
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
			const father = reference(body, "m_TransformParent")?.id ?? 0n
			merge(scene, lift(own, id, tree.above(father), resolve(father)))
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

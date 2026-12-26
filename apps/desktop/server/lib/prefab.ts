import { scalar } from "./yaml"

const MASK = (1n << 63n) - 1n
const MAX_DEPTH = 8
const MAX_PIECES = 4096
const OBJECT = "1"
const TRANSFORMS = new Set(["4", "224"])
const FILTER = "33"
const RENDERERS = new Set(["23", "137"])
const INSTANCE = "1001"
const REFERENCE = String.raw`\{fileID: (-?\d+)(?:,\s+guid: ([0-9a-f]{32}))?[^}]*\}`

const toId = (value: string) => BigInt(value) & MASK

interface Reference {
	id: bigint
	guid?: string
}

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
	pieces: Piece[]
}

interface Block {
	type: string
	id: bigint
	body: string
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
	pieces: [],
})

function* blocks(text: string): Generator<Block> {
	const heads = [...text.matchAll(/^--- !u!(\d+) &(-?\d+)( stripped)?/gm)]
	for (const [i, head] of heads.entries())
		if (!head[3]) yield { type: head[1]!, id: toId(head[2]!), body: text.slice(head.index, heads[i + 1]?.index) }
}

const references = (text: string): Reference[] =>
	[...text.matchAll(new RegExp(REFERENCE, "g"))].map(([, id, guid]) => ({ id: toId(id!), guid }))

const reference = (body: string, key: string): Reference | undefined =>
	references(body.match(new RegExp(`^\\s*${key}: ${REFERENCE}`, "m"))?.[0] ?? "")[0]

const list = (body: string, key: string): Reference[] =>
	references(body.match(new RegExp(`^\\s*${key}:\\r?\\n((?:\\s*- \\{[^}]*\\}\\r?\\n?)*)`, "m"))?.[1] ?? "")

const off = (body: string, key: string) => new RegExp(`^\\s*${key}: 0\\s*$`, "m").test(body)

function put<T>(into: Map<bigint, (T | undefined)[]>, id: bigint, slot: string, value: T | undefined) {
	const slots = [...(into.get(id) ?? [])]
	slots[Number(slot)] = value
	into.set(id, slots)
}

function modify(scene: PrefabScene, body: string) {
	const pattern = new RegExp(
		String.raw`- target: ${REFERENCE}\s+propertyPath: '?(m_IsActive|m_Enabled|m_Name|(m_Materials|m_BlendShapeWeights)\.Array\.data\[(\d{1,4})\])'?\r?\n\s+value: ?([\s\S]*?)\r?\n\s+objectReference: ${REFERENCE}`,
		"g",
	)
	for (const [, target, , property, list, slot, value, , material] of body.matchAll(pattern)) {
		const id = toId(target!)
		if (property === "m_Name") scene.names.set(id, scalar(value!))
		else if (!list) scene.shown.set(id, value!.trim() !== "0")
		else if (list === "m_Materials") put(scene.materials, id, slot!, material)
		else put(scene.weights, id, slot!, Number(value) || 0)
	}
	for (const key of ["m_RemovedComponents", "m_RemovedGameObjects"])
		for (const { id } of list(body, key)) scene.shown.set(id, false)
}

const copy = (scene: PrefabScene): PrefabScene => ({
	shown: new Map(scene.shown),
	materials: new Map(scene.materials),
	names: new Map(scene.names),
	weights: new Map(scene.weights),
	pieces: scene.pieces,
})

function lift(scene: PrefabScene, instance: bigint, parents: bigint[]): PrefabScene {
	const up = (id: bigint) => (id ^ instance) & MASK
	const rekey = <T>(map: Map<bigint, T>) => new Map([...map].map(([id, value]) => [up(id), value]))
	return {
		shown: rekey(scene.shown),
		materials: rekey(scene.materials),
		names: rekey(scene.names),
		weights: rekey(scene.weights),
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
		for (let at = transforms.get(transform); at && !objects.has(at.object); at = transforms.get(at.father))
			objects.add(at.object)
		return [...objects]
	}
	return { above, around: (object: bigint) => [...new Set([object, ...above(byObject.get(object) ?? 0n)])] }
}

function addRenderers(scene: PrefabScene, found: Block[], isModel: (guid: string) => boolean) {
	const { around } = hierarchy(found)
	const filters = new Map<bigint, Reference | undefined>()
	for (const { type, body } of found)
		if (type === FILTER) filters.set(reference(body, "m_GameObject")?.id ?? 0n, reference(body, "m_Mesh"))
	for (const { type, id, body } of found) {
		if (type === OBJECT) {
			scene.names.set(id, scalar(body.match(/^ {2}m_Name: ?(.*(?:\r?\n {4}.*)*)/m)?.[1] ?? ""))
			if (off(body, "m_IsActive")) scene.shown.set(id, false)
		}
		if (!RENDERERS.has(type)) continue
		const object = reference(body, "m_GameObject")?.id ?? 0n
		const mesh = reference(body, "m_Mesh") ?? filters.get(object)
		if (!mesh?.guid || !isModel(mesh.guid) || scene.pieces.length >= MAX_PIECES) continue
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
}

export function readPrefab(
	root: string,
	textOf: (guid: string) => string | undefined,
	isModel: (guid: string) => boolean,
): PrefabScene {
	const done = new Map<string, PrefabScene>()
	const load = (guid: string, trail: string[]): PrefabScene => {
		if (isModel(guid)) return { ...emptyScene(), pieces: [{ model: guid, key: 0n, parents: [] }] }
		const text = textOf(guid)
		if (!text || trail.includes(guid) || trail.length >= MAX_DEPTH) return emptyScene()
		const cached = done.get(guid)
		if (cached) return cached
		const found = [...blocks(text)]
		const scene = emptyScene()
		addRenderers(scene, found, isModel)
		const { above } = hierarchy(found)
		for (const { type, id, body } of found) {
			const source = type === INSTANCE ? reference(body, "m_SourcePrefab")?.guid : undefined
			if (!source) continue
			const base = load(source, [...trail, guid])
			if (!base.pieces.length) continue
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
	materials: Record<string, (string | undefined)[]>
	weights: Record<string, (number | undefined)[]>
}

export function usesOf({ shown, materials, names, weights, pieces }: PrefabScene): ModelUse[] {
	const visible = (id: bigint) => shown.get(id) !== false
	const own = new Set(pieces.flatMap((p) => [p.renderer, ...p.parents]))
	const inherited = <T>(map: Map<bigint, T>) => [...map].filter(([id]) => !own.has(id))
	const hidden = inherited(shown).flatMap(([id, on]) => (on ? [] : [id]))
	const changed = { materials: inherited(materials), weights: inherited(weights) }
	return pieces.map(({ model, key, parents, renderer, mesh }) => {
		const above = parents.toReversed()
		const place = {
			model,
			path: above.map((id) => names.get(id) ?? ""),
			off: above.flatMap((id, depth) => (visible(id) ? [] : [depth])),
			enabled: renderer === undefined || visible(renderer),
		}
		if (mesh !== undefined && renderer !== undefined) {
			const id = String(mesh)
			return {
				...place,
				mesh: id,
				hidden: [],
				materials: { [id]: materials.get(renderer) ?? [] },
				weights: { [id]: weights.get(renderer) ?? [] },
			}
		}
		const inner = (id: bigint) => String((id ^ key) & MASK)
		const within = <T>(entries: [bigint, T][]) =>
			Object.fromEntries(entries.map(([id, value]) => [inner(id), value]))
		return {
			...place,
			mesh: null,
			hidden: hidden.map(inner),
			materials: within(changed.materials),
			weights: within(changed.weights),
		}
	})
}

const NAMED = new Set(["1", "23", "43", "137"])

export interface ModelMeta {
	scale: number
	ids: Record<string, string>
	remap: Record<string, string>
}

export function parseModelMeta(meta: string): ModelMeta {
	const ids = new Map<string, string>()
	const name = (type: string, id: string, text: string) => {
		const key = `${type}:${scalar(text)}`
		if (NAMED.has(type) && !ids.has(key)) ids.set(key, String(toId(id)))
	}
	for (const [, type, id, text] of meta.matchAll(/- first:\s+(\d+): (-?\d+)\r?\n\s+second: (.*)/g))
		name(type!, id!, text!)
	const old = meta.match(/^ {2}fileIDToRecycleName:\r?\n((?: {4}.*\r?\n)*)/m)?.[1] ?? ""
	for (const [, id, text] of old.matchAll(/^ {4}(\d{6,8}): (.*)$/gm)) name(id!.slice(0, -5), id!, text!)
	const remap = [
		...meta.matchAll(
			/type: UnityEngine:Material\s+assembly: .*\r?\n\s+name: (.*)\r?\n\s+second: \{[^}]*guid: ([0-9a-f]{32})/g,
		),
	].map(([, text, guid]) => [scalar(text!), guid!])
	const scale = Number(meta.match(/^\s+globalScale: ([\d.e-]+)/m)?.[1] ?? 1)
	return {
		scale: Number.isFinite(scale) && scale > 0 ? scale : 1,
		ids: Object.fromEntries(ids),
		remap: Object.fromEntries(remap),
	}
}

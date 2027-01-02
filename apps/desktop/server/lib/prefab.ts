import { scalar } from "../../shared/unity-clip"
import { list, off, reference, REFERENCE, splitBlocks, toId, type Block, type Reference } from "../../shared/unity-yaml"
import { changeComponents, componentOf } from "./modular/components"
import { assignedList, declarationOf, reassignedList } from "./parameters"
import { PREFAB_LIMITS, type LookLimits } from "./prefab-limits"
import {
	copyScene,
	emptyScene,
	isBare,
	isFull,
	liftScene,
	MAX_COMPONENTS,
	mergeScene,
	type PrefabScene,
} from "./prefab-scene"
import { keyOf, newAliases, readHierarchy, type Hierarchy } from "./transforms"

const MAX_DEPTH = 8
const OBJECT = "1"
const FILTER = "33"
const RENDERERS = new Set(["23", "137"])
const INSTANCE = "1001"
const BEHAVIOUR = "114"
const STRIPPED_TAG = "EditorOnly"

function put<T>(into: Map<bigint, (T | undefined)[]>, id: bigint, slot: string, value: T | undefined) {
	const slots = [...(into.get(id) ?? [])]
	slots[Number(slot)] = value
	into.set(id, slots)
}

const CHANGE = new RegExp(
	String.raw`^ *${REFERENCE}\s+propertyPath: '?(m_IsActive|m_Enabled|m_Name|m_TagString|m_Mesh|m_Local(?:Position|Rotation|Scale)\.[xyzw]|(m_Materials|m_BlendShapeWeights)\.Array\.data\[(\d{1,4})\])'?\r?\n +value: ?([\s\S]*?)\r?\n +objectReference: ${REFERENCE}`,
)

function modify(scene: PrefabScene, body: string) {
	const changes = body.split("- target:").slice(1)
	scene.components = changeComponents(scene.components, changes)
	for (const change of changes) {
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

function addRenderers(
	scene: PrefabScene,
	found: Block[],
	{ around, transformOf }: Hierarchy,
	resolve: (id: bigint) => bigint,
	{ pieces }: LookLimits,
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
		if (scene.pieces.length >= pieces) {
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

export const isWorld = (text: string) => /^ {2}RespawnHeightY: /m.test(text)

function spawnOf(
	body: string,
	resolve: (id: bigint) => bigint,
	transformOf: Hierarchy["transformOf"],
): bigint | undefined {
	if (!isWorld(body)) return undefined
	const placed = list(body, "spawns").find(({ id }) => id)
	return placed ? resolve(placed.id) : transformOf(reference(body, "m_GameObject")?.id ?? 0n)
}

const RESPAWNED = new RegExp(
	String.raw`^ *propertyPath: '?spawns\.Array\.data\[0\]'?\r?\n +value:.*\r?\n +objectReference: ${REFERENCE}`,
	"m",
)
const respawnedIn = (body: string) => toId(body.match(RESPAWNED)?.[1] ?? 0n)

function addBehaviours(
	scene: PrefabScene,
	found: Block[],
	{ around, transformOf }: Hierarchy,
	resolve: (id: bigint) => bigint,
) {
	for (const block of found) {
		const { type, body } = block
		if (type !== BEHAVIOUR) continue
		const component = scene.components.length < MAX_COMPONENTS ? componentOf(block, resolve) : null
		if (component) scene.components.push(component)
		scene.list ??= assignedList(body)
		const spawn = spawnOf(body, resolve, transformOf)
		if (spawn) scene.spawns.push(spawn)
		const declared = declarationOf(body)
		if (declared)
			scene.declarations.push({ ...declared, parents: around(reference(body, "m_GameObject")?.id ?? 0n) })
	}
}

export function readPrefab(
	root: string,
	textOf: (guid: string) => string | undefined,
	isModel: (guid: string) => boolean,
	limits = PREFAB_LIMITS,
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
		const tree = readHierarchy(found, resolve)
		const scene = { ...emptyScene(), frames: tree.frames }
		addRenderers(scene, found, tree, resolve, limits)
		addBehaviours(scene, found, tree, resolve)
		for (const { type, id, body } of found) {
			const source = type === INSTANCE ? reference(body, "m_SourcePrefab")?.guid : undefined
			if (!source) continue
			if (isFull(scene, limits)) break
			const base = load(source, [...trail, guid])
			if (isBare(base)) continue
			const own = copyScene(base)
			modify(own, body)
			if (isModel(source))
				own.pieces = own.pieces.map((p) => ({ ...p, parents: [...own.names.keys()].slice(0, 1) }))
			const father = reference(body, "m_TransformParent")?.id ?? 0n
			const lifted = liftScene(own, id, tree.above(father), resolve(father), resolve)
			const respawned = respawnedIn(body)
			if (respawned) lifted.spawns = [resolve(respawned)]
			mergeScene(scene, lifted, limits)
		}
		done.set(guid, scene)
		return scene
	}
	return load(root, [])
}

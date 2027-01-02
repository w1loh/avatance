import {
	BUILTIN,
	CLIP,
	MESH,
	MODEL,
	PREFAB,
	type Effect,
	type ModelClip,
	type PrefabLook,
	type PrefabUse,
	type Reaction,
} from "../../shared/types"
import { parseClip } from "./clips"
import { UserError } from "./errors"
import { MATERIAL, MATERIAL_SIZE, parseSurface, withTextures } from "./looks"
import { parseModelMeta } from "./model-meta"
import { readModular } from "./modular/reactions"
import { isParameterList, knownExpressions, mergeParameters, readExpressionParameters } from "./parameters"
import { readPrefab } from "./prefab"
import { PREFAB_LIMITS, type LookLimits } from "./prefab-limits"
import type { PrefabScene } from "./prefab-scene"
import { isGone, usesOf, type ModelUse } from "./prefab-uses"
import { newJoints } from "./transforms"
import { readPathnames, readText, type Part, type Parts } from "./unitypackage"

const PREFAB_SIZE = 64 * 1024 * 1024
export const NESTED_SIZE = 16 * 1024 * 1024
export const META_SIZE = 4 * 1024 * 1024
const CLIP_SIZE = 4 * 1024 * 1024
const MAX_CLIP_KEYS = 1_000_000
export const LIST = /\.asset$/i
export const LIST_SIZE = 1024 * 1024

async function readSources(each: Parts, pathnames: Map<string, string>, root: string, total: number) {
	const prefabs = new Map<string, string>()
	const materials = new Map<string, string>()
	const metas = new Map<string, string>()
	const lists = new Map<string, string>()
	const clips: ModelClip[] = []
	let keys = 0
	let left = total
	const target = (guid: string, part: Part): [Map<string, string>, number] | undefined => {
		const path = pathnames.get(guid) ?? ""
		if (part === "asset.meta") return MODEL.test(path) ? [metas, META_SIZE] : undefined
		if (part !== "asset") return undefined
		if (PREFAB.test(path)) return [prefabs, guid === root ? PREFAB_SIZE : NESTED_SIZE]
		if (LIST.test(path)) return [lists, LIST_SIZE]
		return MATERIAL.test(path) ? [materials, MATERIAL_SIZE] : undefined
	}
	await each(async (guid, part, body, size) => {
		const path = pathnames.get(guid) ?? ""
		if (guid === root && part === "asset" && size > PREFAB_SIZE)
			throw new UserError("prefab が大きすぎるため表示に対応していません。")
		const isClip = part === "asset" && CLIP.test(path) && keys < MAX_CLIP_KEYS
		const [into, limit = 0] = isClip ? [null, CLIP_SIZE] : (target(guid, part) ?? [])
		if (size > limit || (guid !== root && size > left)) return
		const text = await readText(body, limit)
		if (into === lists && !isParameterList(text)) return
		if (guid !== root) left -= size
		into?.set(guid, text)
		const clip = isClip && parseClip(path, text)
		if (!clip) return
		clips.push(clip)
		for (const curve of clip.curves) keys += curve.keys.length
	})
	return { prefabs, materials, metas, lists, clips }
}

const converted = <T, U>(record: Record<string, T>, to: (value: T) => U): Record<string, U> =>
	Object.fromEntries(Object.entries(record).map(([id, value]) => [id, to(value)]))

const newTranslator =
	(seats: Map<string, number>, seat: (id: bigint) => number, indexOf: (guid: string | undefined) => number | null) =>
	({ base, node, bones, swaps, materials, weights, ...rest }: ModelUse): PrefabUse => ({
		...rest,
		base: base ? seat(base) : null,
		node: node ? seat(node) : null,
		bones: bones.map((id) => (id ? seat(id) : -1)),
		swaps: converted(swaps, ({ id, guid }) => ({
			model: seats.get(guid ?? "") ?? null,
			mesh: guid ? String(id) : "",
		})),
		materials: converted(materials, (guids) => Array.from(guids, indexOf)),
		weights: converted(weights, (values) => Array.from(values, (value) => value ?? null)),
	})

const isShown = ({ enabled, off }: ModelUse) => enabled && !off.length

function pickModels(
	scene: PrefabScene,
	pathnames: Map<string, string>,
	metas: Map<string, string>,
	limits: LookLimits,
) {
	const isReadable = (guid: string | undefined) => {
		const path = pathnames.get(guid ?? "") ?? ""
		return MODEL.test(path) || MESH.test(path) || path === BUILTIN.path
	}
	const used = usesOf(scene, limits.entries).filter((use) => use.model)
	const found = used.filter((use) => isReadable(use.model)).sort((a, b) => Number(isShown(b)) - Number(isShown(a)))
	if (!found.length) throw new UserError("表示できる FBX などのモデルが見つかりませんでした。")
	const swapped = found.flatMap((use) => Object.values(use.swaps).flatMap(({ guid }) => guid ?? []))
	const guids = [...new Set([...found.map((use) => use.model), ...swapped.filter(isReadable)])]
	const models = new Map(guids.slice(0, limits.models).map((guid) => [guid, parseModelMeta(metas.get(guid) ?? "")]))
	return {
		models,
		uses: found.filter((use) => models.has(use.model)),
		missing: used.filter((use) => !use.gone && !models.has(use.model)).length,
	}
}

function readDeclared(scene: PrefabScene, lists: Map<string, string>) {
	const declared = scene.declarations.filter(({ parents }) => !isGone(scene, parents))
	const list = scene.list === undefined ? "" : lists.get(scene.list)
	const known = new Map([...declared.flatMap((d) => d.known), ...knownExpressions(list ?? "")])
	const { reactions, grafts, synced } = readModular(scene, known)
	return {
		reactions,
		grafts,
		synced: mergeParameters([
			...readExpressionParameters(list ?? ""),
			...declared.flatMap(({ synced }, i) => synced.map((p) => (p.own ? { ...p, name: `${i}:${p.name}` } : p))),
			...synced,
		]),
		dynamic: list === undefined || declared.some((d) => d.dynamic),
	}
}

const materialsIn = (reactions: Reaction<string>[]) =>
	reactions.flatMap(({ effects }) =>
		effects.flatMap((effect) => {
			if (effect.kind === "material") return [effect.to]
			return effect.kind === "swap" ? [effect.from, effect.to] : []
		}),
	)

const placed = (effect: Effect<string>, indexOf: (guid: string | null) => number | null): Effect => {
	if (effect.kind === "material") return { ...effect, to: indexOf(effect.to) }
	return effect.kind === "swap" ? { ...effect, from: indexOf(effect.from), to: indexOf(effect.to) } : effect
}

export async function readPrefabLook(
	each: Parts,
	pathname: string,
	dir: string,
	limits = PREFAB_LIMITS,
): Promise<{ look: Omit<PrefabLook, "id">; textures: string[]; spawn: number | null }> {
	const pathnames = await readPathnames(each)
	const root = [...pathnames].find(([, path]) => path === pathname)?.[0]
	if (!root) throw new UserError("unitypackage の中に見つかりません。", 404)
	const sources = await readSources(each, pathnames, root, limits.sources)
	const scene = readPrefab(
		root,
		(guid) => sources.prefabs.get(guid),
		(guid) => MODEL.test(pathnames.get(guid) ?? ""),
		limits,
	)
	const { models, uses, missing } = pickModels(scene, pathnames, sources.metas, limits)
	const { reactions, grafts, synced, dynamic } = readDeclared(scene, sources.lists)
	const needed = new Set<string | null | undefined>([
		...materialsIn(reactions),
		...uses.flatMap((u) => Object.values(u.materials).flat()),
		...[...models.values()].flatMap((m) => Object.values(m.remap)),
	])
	const guessing = uses.some((u) => u.mesh === null && !Object.keys(models.get(u.model)!.remap).length)
	const rank = ([guid]: [string, string]) => (needed.has(guid) ? 0 : 1)
	const chosen = [...sources.materials]
		.filter((material) => guessing || !rank(material))
		.sort((a, b) => rank(a) - rank(b))
	const { materials, textures } = await withTextures(each, dir, pathnames, chosen, limits.textures)
	const order = new Map(chosen.map(([guid], index) => [guid, index]))
	const indexOf = (guid: string | null | undefined) => order.get(guid ?? "") ?? null
	const seats = new Map([...models.keys()].map((guid, index) => [guid, index]))
	const { joints, seat, seatObject } = newJoints(scene)
	const toUse = newTranslator(seats, seat, indexOf)
	const [spawned] = scene.spawns
	const spawn = spawned ? seat(spawned) : null
	return {
		look: {
			synced,
			dynamic,
			reactions: reactions.map((reaction) => ({
				...reaction,
				effects: reaction.effects.map((effect) => placed(effect, indexOf)),
			})),
			grafts: grafts.map(({ host, ...graft }) => ({ ...graft, joint: seatObject(host) })),
			missing: scene.missing + missing,
			materials: scene.spawns.length
				? materials.map((material, i) => ({ ...material, ...parseSurface(chosen[i]![1]) }))
				: materials,
			clips: sources.clips.sort((a, b) => a.path.localeCompare(b.path, "ja")),
			models: [...models].map(([guid, { scale, ids, remap }]) => ({
				path: pathnames.get(guid)!,
				scale,
				ids,
				remap: converted(remap, indexOf),
				uses: uses.filter((u) => u.model === guid).map(toUse),
			})),
			joints,
		},
		textures,
		spawn,
	}
}

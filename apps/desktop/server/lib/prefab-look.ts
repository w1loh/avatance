import { MODEL, PREFAB, type ModelClip, type PrefabLook, type PrefabUse } from "../../shared/types"
import { parseClip } from "./clips"
import { UserError } from "./errors"
import { MATERIAL, MATERIAL_SIZE, withTextures, type Read } from "./looks"
import { parseModelMeta } from "./model-meta"
import { readPrefab, usesOf, type ModelUse } from "./prefab"
import { eachPart, firstLine, readText, type Part } from "./unitypackage"

const MAX_MODELS = 32
const PREFAB_SIZE = 64 * 1024 * 1024
const NESTED_SIZE = 16 * 1024 * 1024
const META_SIZE = 4 * 1024 * 1024
const CLIP = /\.anim$/i
const CLIP_SIZE = 4 * 1024 * 1024
const MAX_CLIP_KEYS = 1_000_000
const SOURCE_TOTAL = 128 * 1024 * 1024

async function readPathnames(read: Read): Promise<Map<string, string>> {
	const pathnames = new Map<string, string>()
	await eachPart(await read(), async (guid, part, body) => {
		if (part === "pathname") pathnames.set(guid, firstLine(await readText(body)))
	})
	return pathnames
}

async function readSources(read: Read, pathnames: Map<string, string>, root: string) {
	const prefabs = new Map<string, string>()
	const materials = new Map<string, string>()
	const metas = new Map<string, string>()
	const clips: ModelClip[] = []
	let keys = 0
	let left = SOURCE_TOTAL
	const target = (guid: string, part: Part): [Map<string, string>, number] | undefined => {
		const path = pathnames.get(guid) ?? ""
		if (part === "asset.meta") return MODEL.test(path) ? [metas, META_SIZE] : undefined
		if (part !== "asset") return undefined
		if (PREFAB.test(path)) return [prefabs, guid === root ? PREFAB_SIZE : NESTED_SIZE]
		return MATERIAL.test(path) ? [materials, MATERIAL_SIZE] : undefined
	}
	await eachPart(await read(), async (guid, part, body, size) => {
		const path = pathnames.get(guid) ?? ""
		if (guid === root && part === "asset" && size > PREFAB_SIZE)
			throw new UserError("prefab が大きすぎるため表示に対応していません。")
		const isClip = part === "asset" && CLIP.test(path) && keys < MAX_CLIP_KEYS
		const [into, limit = 0] = isClip ? [null, CLIP_SIZE] : (target(guid, part) ?? [])
		if (size > limit || (guid !== root && size > left)) return
		if (guid !== root) left -= size
		const text = await readText(body, limit)
		into?.set(guid, text)
		const clip = isClip && parseClip(path, text)
		if (!clip) return
		clips.push(clip)
		for (const curve of clip.curves) keys += curve.keys.length
	})
	return { prefabs, materials, metas, clips }
}

const isShown = ({ enabled, off }: ModelUse) => enabled && !off.length

export async function readPrefabLook(
	read: Read,
	pathname: string,
	dir: string,
): Promise<{ look: Omit<PrefabLook, "id">; textures: string[] }> {
	const pathnames = await readPathnames(read)
	const root = [...pathnames].find(([, path]) => path === pathname)?.[0]
	if (!root) throw new UserError("unitypackage の中に見つかりません。", 404)
	const sources = await readSources(read, pathnames, root)
	const scene = readPrefab(
		root,
		(guid) => sources.prefabs.get(guid),
		(guid) => MODEL.test(pathnames.get(guid) ?? ""),
	)
	if (!scene.pieces.length) throw new UserError("この prefab が使う FBX は unitypackage に入っていません。")
	const found = usesOf(scene).sort((a, b) => Number(isShown(b)) - Number(isShown(a)))
	const models = new Map(
		[...new Set(found.map((use) => use.model))]
			.slice(0, MAX_MODELS)
			.map((guid) => [guid, parseModelMeta(sources.metas.get(guid) ?? "")]),
	)
	const uses = found.filter((use) => models.has(use.model))
	const used = new Set<string | undefined>([
		...uses.flatMap((u) => Object.values(u.materials).flat()),
		...[...models.values()].flatMap((m) => Object.values(m.remap)),
	])
	const guessing = uses.some((u) => u.mesh === null && !Object.keys(models.get(u.model)!.remap).length)
	const rank = ([guid]: [string, string]) => (used.has(guid) ? 0 : 1)
	const chosen = [...sources.materials]
		.filter((material) => guessing || !rank(material))
		.sort((a, b) => rank(a) - rank(b))
	const { materials, textures } = await withTextures(read, dir, pathnames, chosen)
	const order = new Map(chosen.map(([guid], index) => [guid, index]))
	const indexOf = (guid: string | undefined) => order.get(guid ?? "") ?? null
	const toUse = ({ mesh, path, off, enabled, hidden, materials: slots, weights }: ModelUse): PrefabUse => ({
		mesh,
		path,
		off,
		enabled,
		hidden,
		materials: Object.fromEntries(
			Object.entries(slots).map(([id, guids]) => [id, Array.from(guids, (guid) => indexOf(guid))]),
		),
		weights: Object.fromEntries(
			Object.entries(weights).map(([id, values]) => [id, Array.from(values, (value) => value ?? null)]),
		),
	})
	return {
		look: {
			materials,
			clips: sources.clips.sort((a, b) => a.path.localeCompare(b.path, "ja")),
			models: [...models].map(([guid, { scale, ids, remap }]) => ({
				path: pathnames.get(guid)!,
				scale,
				ids,
				remap: Object.fromEntries(Object.entries(remap).map(([name, material]) => [name, indexOf(material)])),
				uses: uses.filter((u) => u.model === guid).map(toUse),
			})),
		},
		textures,
	}
}

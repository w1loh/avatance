import { join } from "node:path"
import type { Readable } from "node:stream"
import { MODEL, PREFAB, type LookMaterial, type ModelClip, type PrefabLook, type PrefabUse } from "../../shared/types"
import { parseClip } from "./clips"
import { UserError } from "./errors"
import { parseModelMeta, readPrefab, usesOf, type ModelMeta, type ModelUse } from "./prefab"
import { eachPart, firstLine, readText, writeBody, type Part } from "./unitypackage"

const MATERIAL_SIZE = 1024 * 1024
const MATERIAL_TOTAL = 64 * 1024 * 1024
const MATERIAL = /\.mat$/i
const PREFAB_SIZE = 64 * 1024 * 1024
const NESTED_SIZE = 16 * 1024 * 1024
const META_SIZE = 4 * 1024 * 1024
const CLIP = /\.anim$/i
const CLIP_SIZE = 4 * 1024 * 1024
const MAX_CLIP_KEYS = 1_000_000
const SOURCE_TOTAL = 128 * 1024 * 1024
const TEXTURE = /\.(png|jpe?g)$/i
const MAX_TEXTURES = 64
const MAX_TEXTURE = 64 * 1024 * 1024
const TEXTURE_TOTAL = 512 * 1024 * 1024

export function parseMaterial(name: string, text: string): Omit<LookMaterial, "texture"> & { guid?: string } {
	const number = (key: string, fallback: number) => {
		const value = Number(text.match(new RegExp(`^\\s*- ${key}: (-?[\\d.]+(?:e-?\\d+)?)\\s*$`, "m"))?.[1])
		return Number.isFinite(value) ? value : fallback
	}
	const rgba = text.match(/^\s*- _Color: \{r: (-?[\d.e-]+), g: (-?[\d.e-]+), b: (-?[\d.e-]+), a: (-?[\d.e-]+)\}/m)
	const color = (rgba ? rgba.slice(1).map(Number) : [1, 1, 1, 1]).map((v) =>
		Number.isFinite(v) ? Math.min(Math.max(v, 0), 1) : 1,
	) as LookMaterial["color"]
	const cutoff = number("_Cutoff", 0.5)
	const queue = Number(text.match(/^\s*m_CustomRenderQueue: (-?\d+)/m)?.[1] ?? -1)
	return {
		name,
		color,
		cutoff,
		alpha: cutoff !== 0.5 || queue >= 2450,
		guid: text.match(/- _MainTex:\s+m_Texture: \{fileID: \d+, guid: ([0-9a-f]{32})/)?.[1],
	}
}

type Read = () => Promise<Readable>
type Textured = { materials: LookMaterial[]; textures: string[] }

const materialName = (pathname: string) => pathname.replace(/^.*\//, "").replace(MATERIAL, "")

async function withTextures(
	read: Read,
	dir: string,
	pathnames: Map<string, string>,
	bodies: [guid: string, text: string][],
): Promise<Textured> {
	const found = bodies.map(([guid, text]) => parseMaterial(materialName(pathnames.get(guid)!), text))
	const wanted = new Map<string, number>()
	for (const { guid } of found)
		if (guid && TEXTURE.test(pathnames.get(guid) ?? "") && !wanted.has(guid) && wanted.size < MAX_TEXTURES)
			wanted.set(guid, wanted.size)
	const textures: string[] = []
	let written = 0
	if (wanted.size)
		await eachPart(await read(), async (guid, part, body, size) => {
			const index = wanted.get(guid)
			if (part !== "asset" || index === undefined || written + size > TEXTURE_TOTAL) return
			written += size
			const ext = pathnames.get(guid)!.match(TEXTURE)![1]!.toLowerCase()
			const file = join(dir, `t${index}.${ext}`)
			await writeBody(body, file, MAX_TEXTURE)
			textures[index] = file
		})
	return {
		materials: found.map(({ guid, ...rest }) => {
			const index = guid === undefined ? undefined : wanted.get(guid)
			return { ...rest, texture: index !== undefined && textures[index] ? index : null }
		}),
		textures,
	}
}

export async function readMaterials(read: Read, dir: string): Promise<Textured> {
	const pathnames = new Map<string, string>()
	const bodies = new Map<string, string>()
	let kept = 0
	await eachPart(await read(), async (guid, part, body, size) => {
		if (part === "pathname") pathnames.set(guid, firstLine(await readText(body)))
		else if (part === "asset" && size <= MATERIAL_SIZE && kept + size <= MATERIAL_TOTAL) {
			kept += size
			bodies.set(guid, await readText(body, MATERIAL_SIZE))
		}
	})
	const materials = [...bodies].filter(([guid]) => MATERIAL.test(pathnames.get(guid) ?? ""))
	return withTextures(read, dir, pathnames, materials)
}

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
		if (part === "asset" && CLIP.test(path) && size <= CLIP_SIZE && keys < MAX_CLIP_KEYS) {
			const clip = parseClip(path, await readText(body, CLIP_SIZE))
			if (!clip) return
			clips.push(clip)
			for (const curve of clip.curves) keys += curve.keys.length
			return
		}
		const [into, limit] = target(guid, part) ?? []
		if (!into || !limit) return
		if (guid === root) {
			if (size > limit) throw new UserError("prefab が大きすぎるため表示に対応していません。")
		} else {
			if (size > limit || size > left) return
			left -= size
		}
		into.set(guid, await readText(body, limit))
	})
	return { prefabs, materials, metas, clips }
}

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
	const uses = usesOf(scene)
	const models = new Map<string, ModelMeta>()
	for (const { model } of uses) models.set(model, parseModelMeta(sources.metas.get(model) ?? ""))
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

import { join } from "node:path"
import type { LookMaterial } from "../../shared/types"
import { PREFAB_LIMITS } from "./prefab-limits"
import { firstLine, readText, writeBody, type Parts } from "./unitypackage"

export const MATERIAL_SIZE = 1024 * 1024
const MATERIAL_TOTAL = 64 * 1024 * 1024
export const MATERIAL = /\.mat$/i
export const TEXTURE = /\.(png|jpe?g)$/i
const MAX_TEXTURE = 64 * 1024 * 1024
const TEXTURE_TOTAL = 512 * 1024 * 1024

const TILE =
	/^ *- _MainTex:\s+m_Texture: .*\s+m_Scale: \{x: ([^,}]+), y: ([^,}]+)\}\s+m_Offset: \{x: ([^,}]+), y: ([^,}]+)\}/m

export function parseSurface(text: string): Pick<LookMaterial, "clear" | "tile"> {
	const tile = text.match(TILE)?.slice(1).map(Number)
	const queue = Number(text.match(/^ *m_CustomRenderQueue: (-?\d+)/m)?.[1] ?? -1)
	return {
		clear: queue >= 3000 || /^ *RenderType: Transparent/m.test(text),
		...(tile?.every(Number.isFinite) ? { tile: tile as LookMaterial["tile"] } : {}),
	}
}

export function parseMaterial(name: string, text: string): Omit<LookMaterial, "texture"> & { guid?: string } {
	const number = (key: string, fallback: number) => {
		const value = Number(text.match(new RegExp(`^ *- ${key}: (-?[\\d.]+(?:e-?\\d+)?)\\s*$`, "m"))?.[1])
		return Number.isFinite(value) ? value : fallback
	}
	const rgba = text.match(/^ *- _Color: \{r: (-?[\d.e-]+), g: (-?[\d.e-]+), b: (-?[\d.e-]+), a: (-?[\d.e-]+)\}/m)
	const color = (rgba ? rgba.slice(1).map(Number) : [1, 1, 1, 1]).map((v) =>
		Number.isFinite(v) ? Math.min(Math.max(v, 0), 1) : 1,
	) as LookMaterial["color"]
	const cutoff = number("_Cutoff", 0.5)
	const queue = Number(text.match(/^ *m_CustomRenderQueue: (-?\d+)/m)?.[1] ?? -1)
	return {
		name,
		color,
		cutoff,
		alpha: cutoff !== 0.5 || queue >= 2450,
		guid: text.match(/- _MainTex:\s+m_Texture: \{fileID: \d+, guid: ([0-9a-f]{32})/)?.[1],
	}
}

type Textured = { materials: LookMaterial[]; textures: string[] }

const materialName = (pathname: string) => pathname.replace(/^.*\//, "").replace(MATERIAL, "")

export async function withTextures(
	each: Parts,
	dir: string,
	pathnames: Map<string, string>,
	bodies: [guid: string, text: string][],
	limit = PREFAB_LIMITS.textures,
): Promise<Textured> {
	const found = bodies.map(([guid, text]) => parseMaterial(materialName(pathnames.get(guid)!), text))
	const wanted = new Map<string, number>()
	for (const { guid } of found)
		if (guid && TEXTURE.test(pathnames.get(guid) ?? "") && !wanted.has(guid) && wanted.size < limit)
			wanted.set(guid, wanted.size)
	const textures: string[] = []
	let written = 0
	if (wanted.size)
		await each(async (guid, part, body, size) => {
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

export async function readMaterials(each: Parts, dir: string): Promise<Textured> {
	const pathnames = new Map<string, string>()
	const bodies = new Map<string, string>()
	let kept = 0
	await each(async (guid, part, body, size) => {
		if (part === "pathname") pathnames.set(guid, firstLine(await readText(body)))
		else if (part === "asset" && size <= MATERIAL_SIZE && kept + size <= MATERIAL_TOTAL) {
			kept += size
			bodies.set(guid, await readText(body, MATERIAL_SIZE))
		}
	})
	const materials = [...bodies].filter(([guid]) => MATERIAL.test(pathnames.get(guid) ?? ""))
	return withTextures(each, dir, pathnames, materials)
}

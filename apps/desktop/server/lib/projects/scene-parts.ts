import { createReadStream } from "node:fs"
import { readFile, stat } from "node:fs/promises"
import { join } from "node:path"
import { Readable } from "node:stream"
import { BUILTIN, MESH, MODEL, PREFAB } from "../../../shared/types"
import { MATERIAL, MATERIAL_SIZE, TEXTURE } from "../looks"
import { each } from "../pool"
import { META_SIZE, NESTED_SIZE } from "../prefab-look"
import type { PartHandler, Parts } from "../unitypackage"
import { READERS } from "./files"

const MAX_ASSETS = 20_000
const ROOT = "scene"

const sizeOf = (path: string) =>
	stat(path).then(
		(s) => s.size,
		() => Infinity,
	)
export const readSmall = async (path: string, limit: number) =>
	(await sizeOf(path)) <= limit ? readFile(path, "utf8").catch(() => "") : ""
const guidsIn = (text: string) => new Set([...text.matchAll(/\bguid: ([0-9a-f]{32})\b/g)].map((m) => m[1]!))

const FOLLOWED: [RegExp, number, string][] = [
	[PREFAB, NESTED_SIZE, ""],
	[MATERIAL, MATERIAL_SIZE, ""],
	[MODEL, META_SIZE, ".meta"],
]
const KEPT = [PREFAB, MATERIAL, MODEL, MESH, TEXTURE]

async function gather(
	project: string,
	guids: Map<string, string>,
	text: string,
): Promise<[guid: string, path: string][]> {
	const found = new Map<string, string>()
	let next = [...guidsIn(text)]
	while (next.length) {
		const fresh = next.flatMap((guid): [string, string][] => {
			const path = guids.get(guid)
			return path && !found.has(guid) && KEPT.some((kind) => kind.test(path)) ? [[guid, path]] : []
		})
		for (const [guid, path] of fresh.slice(0, MAX_ASSETS - found.size)) found.set(guid, path)
		const linked = new Set<string>()
		await each(fresh, READERS, async ([, path]) => {
			const [, limit, suffix] = FOLLOWED.find(([kind]) => kind.test(path)) ?? []
			if (limit === undefined) return
			for (const guid of guidsIn(await readSmall(join(project, path + suffix), limit)))
				if (!found.has(guid)) linked.add(guid)
		})
		next = found.size < MAX_ASSETS ? [...linked] : []
	}
	return [...found]
}

async function pass(handle: PartHandler, guid: string, part: "asset" | "asset.meta", file: string) {
	const size = await sizeOf(file)
	if (size === Infinity) return
	const body = createReadStream(file)
	try {
		await handle(guid, part, body, size)
	} finally {
		body.destroy()
	}
}

export async function readParts(
	project: string,
	guids: Map<string, string>,
	root: { path: string; text: string },
	builtin = false,
): Promise<Parts> {
	const files = await gather(project, guids, root.text)
	return async (handle) => {
		const text = (value: string) => [Readable.from([Buffer.from(value)]), Buffer.byteLength(value)] as const
		await handle(ROOT, "pathname", ...text(root.path))
		await handle(ROOT, "asset", ...text(root.text))
		if (builtin) await handle(BUILTIN.guid, "pathname", ...text(BUILTIN.path))
		for (const [guid, path] of files) {
			await handle(guid, "pathname", ...text(path))
			if (MODEL.test(path)) await pass(handle, guid, "asset.meta", join(project, `${path}.meta`))
			else await pass(handle, guid, "asset", join(project, path))
		}
	}
}

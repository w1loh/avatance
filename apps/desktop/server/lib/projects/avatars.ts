import { createReadStream } from "node:fs"
import { readFile, stat } from "node:fs/promises"
import { join } from "node:path"
import { Readable } from "node:stream"
import { MODEL, PREFAB, type PrefabLook, type ProjectAvatar } from "../../../shared/types"
import { UserError } from "../errors"
import type { Library } from "../library"
import { MATERIAL, MATERIAL_SIZE, TEXTURE } from "../looks"
import { each } from "../pool"
import { LIST, META_SIZE, NESTED_SIZE, readPrefabLook } from "../prefab-look"
import { inTempDir, keepLook } from "../unity-assets"
import type { PartHandler, Parts } from "../unitypackage"
import { READERS, readGuids } from "./files"
import { isDescribed, sceneRoots, sourcesOf, type SceneRoot } from "./scene"

const SCENE = /^Assets\/.*\.unity$/i
const SCENE_SIZE = 64 * 1024 * 1024
const MAX_SCENES = 40
const MAX_ASSETS = 20_000
const MAX_DEPTH = 8
const ROOT = "scene"

interface Place {
	id: string
	path: string
}
interface Kept {
	project: string
	path: string
	guids: Map<string, string>
	paths: Set<string>
	roots: Map<string, SceneRoot>
}

const sizeOf = (path: string) =>
	stat(path).then(
		(s) => s.size,
		() => Infinity,
	)
const readSmall = async (path: string, limit: number) =>
	(await sizeOf(path)) <= limit ? readFile(path, "utf8").catch(() => "") : ""
const guidsIn = (text: string) => new Set([...text.matchAll(/\bguid: ([0-9a-f]{32})\b/g)].map((m) => m[1]!))

const FOLLOWED: [RegExp, number, string][] = [
	[PREFAB, NESTED_SIZE, ""],
	[MATERIAL, MATERIAL_SIZE, ""],
	[MODEL, META_SIZE, ".meta"],
]
const KEPT = [PREFAB, MATERIAL, MODEL, TEXTURE, LIST]

async function gather({ path: project, guids }: Kept, text: string): Promise<[guid: string, path: string][]> {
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

const folderParts =
	(project: string, files: [string, string][], root: { path: string; text: string }): Parts =>
	async (handle) => {
		const text = (value: string) => [Readable.from([Buffer.from(value)]), Buffer.byteLength(value)] as const
		await handle(ROOT, "pathname", ...text(root.path))
		await handle(ROOT, "asset", ...text(root.text))
		for (const [guid, path] of files) {
			await handle(guid, "pathname", ...text(path))
			if (MODEL.test(path)) await pass(handle, guid, "asset.meta", join(project, `${path}.meta`))
			else await pass(handle, guid, "asset", join(project, path))
		}
	}

export class ProjectAvatars {
	private kept: Kept | null = null

	constructor(
		private readonly lib: Library,
		private readonly find: (id: string) => Promise<Place>,
	) {}

	private async scenes({ path, guids }: Kept): Promise<string[]> {
		const dated = await Promise.all(
			[...guids.values()]
				.filter((p) => SCENE.test(p))
				.map(async (scene) => {
					const found = await stat(join(path, scene)).catch(() => null)
					return { scene, size: found?.size ?? Infinity, at: found?.mtimeMs ?? 0 }
				}),
		)
		return dated
			.filter(({ size }) => size <= SCENE_SIZE)
			.sort((a, b) => b.at - a.at)
			.slice(0, MAX_SCENES)
			.map(({ scene }) => scene)
	}

	private describer({ path, guids }: Kept) {
		const known = new Map<string, Promise<boolean>>()
		const described = (guid: string, trail: string[] = []): Promise<boolean> => {
			const source = guids.get(guid)
			if (!source || !PREFAB.test(source) || trail.includes(guid) || trail.length >= MAX_DEPTH)
				return Promise.resolve(false)
			const cached = known.get(guid)
			if (cached) return cached
			const found = readSmall(join(path, source), NESTED_SIZE).then(async (text) => {
				if (isDescribed(text)) return true
				for (const inner of sourcesOf(text)) if (await described(inner, [...trail, guid])) return true
				return false
			})
			known.set(guid, found)
			return found
		}
		return async ({ described: own, sources }: SceneRoot) => {
			if (own) return true
			for (const guid of sources) if (await described(guid)) return true
			return false
		}
	}

	async list(id: string): Promise<ProjectAvatar[]> {
		const { path } = await this.find(id)
		const guids = await readGuids(path, () => () => {})
		const kept: Kept = { project: id, path, guids, paths: new Set(guids.values()), roots: new Map() }
		const isAvatar = this.describer(kept)
		const avatars: ProjectAvatar[] = []
		for (const scene of await this.scenes(kept)) {
			for (const root of sceneRoots(await readSmall(join(path, scene), SCENE_SIZE))) {
				if (!(await isAvatar(root))) continue
				const key = `${scene}#${root.id}`
				kept.roots.set(key, root)
				avatars.push({ key, name: root.name || "アバター", scene, active: root.active })
			}
		}
		this.kept = kept
		return avatars.sort((a, b) => Number(b.active) - Number(a.active))
	}

	private async open(id: string): Promise<Kept> {
		if (this.kept?.project !== id) await this.list(id)
		return this.kept!
	}

	async look(id: string, key: string): Promise<PrefabLook> {
		const kept = await this.open(id)
		const root = kept.roots.get(key)
		if (!root) throw new UserError("アバターが見つかりません。再度開いてください。", 404)
		const path = `${key}.prefab`
		const parts = folderParts(kept.path, await gather(kept, root.text), { path, text: root.text })
		return inTempDir(this.lib, async (dir) => {
			const { look, textures } = await readPrefabLook(parts, path, dir)
			return { id: await keepLook(dir, textures), ...look }
		})
	}

	async model(id: string, path: string): Promise<string> {
		const kept = await this.open(id)
		if (!MODEL.test(path) || !kept.paths.has(path)) throw new UserError("ファイルが見つかりません。", 404)
		return join(kept.path, path)
	}
}

import { stat } from "node:fs/promises"
import { join } from "node:path"
import { version } from "../../../package.json"
import { MESH, MODEL, PREFAB, type PrefabLook, type ProjectAvatar } from "../../../shared/types"
import { transaction } from "../db"
import { UserError } from "../errors"
import type { Library } from "../library"
import { NESTED_SIZE, readPrefabLook } from "../prefab-look"
import { inTempDir, keepLook } from "../unity-assets"
import { readGuids } from "./files"
import { isDescribed, sceneRoots, sourcesOf, type SceneRoot } from "./scene"
import { readParts, readSmall } from "./scene-parts"

const SCENE = /^Assets\/.*\.unity$/i
const SCENE_SIZE = 64 * 1024 * 1024
const MAX_SCENES = 40
const MAX_DEPTH = 8

interface Place {
	id: string
	path: string
}
interface SceneFile {
	scene: string
	size: number
	at: number
}
interface Found extends Pick<ProjectAvatar, "key" | "name" | "scene" | "active" | "saved"> {}
interface Kept {
	project: string
	path: string
	guids: Map<string, string>
	paths: Set<string>
	roots: Map<string, SceneRoot>
}

export class ProjectAvatars {
	private kept: Kept | null = null

	constructor(
		private readonly lib: Library,
		private readonly find: (id: string) => Promise<Place>,
	) {}

	private async scenes({ path, guids }: Kept): Promise<SceneFile[]> {
		const dated = await Promise.all(
			[...guids.values()]
				.filter((p) => SCENE.test(p))
				.map(async (scene): Promise<SceneFile> => {
					const found = await stat(join(path, scene)).catch(() => null)
					return { scene, size: found?.size ?? Infinity, at: found?.mtimeMs ?? 0 }
				}),
		)
		return dated
			.filter(({ size }) => size <= SCENE_SIZE)
			.sort((a, b) => b.at - a.at)
			.slice(0, MAX_SCENES)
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

	private async savedAt({ path, guids }: Kept, { sources }: SceneRoot, scene: number): Promise<number> {
		const times = await Promise.all(
			sources.map((guid) =>
				stat(join(path, guids.get(guid) ?? "")).then(
					(s) => s.mtimeMs,
					() => 0,
				),
			),
		)
		return Math.floor(Math.max(scene, ...times))
	}

	stored(id: string): ProjectAvatar[] {
		return this.lib
			.all(
				"SELECT key, name, scene, active, saved, picture, pictured, drawn_by FROM project_avatars WHERE project_id = ? ORDER BY position",
				id,
			)
			.map(({ active, pictured, drawn_by, ...row }) => ({
				...row,
				active: !!active,
				fresh: !!row.picture && pictured === row.saved && drawn_by === version,
			})) as ProjectAvatar[]
	}

	private store({ id, path }: Place, found: Found[]): void {
		transaction(this.lib.db, () => {
			this.lib.run("INSERT INTO projects (id, path) VALUES (?, ?) ON CONFLICT(id) DO NOTHING", id, path)
			const keys = new Set(found.map(({ key }) => key))
			for (const { key, picture } of this.stored(id)) {
				if (keys.has(key)) continue
				this.lib.run("DELETE FROM project_avatars WHERE project_id = ? AND key = ?", id, key)
				void this.lib.thumbnails.discard(picture)
			}
			for (const [position, { key, name, scene, active, saved }] of found.entries())
				this.lib.run(
					`INSERT INTO project_avatars (project_id, key, name, scene, active, position, saved) VALUES (?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT(project_id, key) DO UPDATE SET name = excluded.name, scene = excluded.scene, active = excluded.active,
          position = excluded.position, saved = excluded.saved
        WHERE (name, scene, active, position, saved) IS NOT (excluded.name, excluded.scene, excluded.active, excluded.position, excluded.saved)`,
					id,
					key,
					name,
					scene,
					Number(active),
					position,
					saved,
				)
		})
	}

	async setPicture(id: string, key: string, saved: number, image: string): Promise<void> {
		const before = this.stored(id).find((avatar) => avatar.key === key)
		if (!before) throw new UserError("アバターが見つかりません。", 404)
		const name = await this.lib.thumbnails.save(image)
		const kept = this.lib.run(
			"UPDATE project_avatars SET picture = ?, pictured = ?, drawn_by = ? WHERE project_id = ? AND key = ? AND picture IS ?",
			name,
			saved,
			version,
			id,
			key,
			before.picture,
		)
		await this.lib.thumbnails.discard(kept ? before.picture : name)
	}

	async list(id: string): Promise<ProjectAvatar[]> {
		const place = await this.find(id)
		const { path } = place
		const guids = await readGuids(path, () => () => {})
		const kept: Kept = { project: id, path, guids, paths: new Set(guids.values()), roots: new Map() }
		const isAvatar = this.describer(kept)
		const avatars: Found[] = []
		for (const { scene, at } of await this.scenes(kept)) {
			for (const root of sceneRoots(await readSmall(join(path, scene), SCENE_SIZE))) {
				if (!(await isAvatar(root))) continue
				const key = `${scene}#${root.id}`
				kept.roots.set(key, root)
				avatars.push({
					key,
					name: root.name || "アバター",
					scene,
					active: root.active,
					saved: await this.savedAt(kept, root, at),
				})
			}
		}
		this.kept = kept
		this.store(
			place,
			avatars.sort((a, b) => Number(b.active) - Number(a.active)),
		)
		return this.stored(id)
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
		const parts = await readParts(kept.path, kept.guids, { path, text: root.text })
		return inTempDir(this.lib, async (dir) => {
			const { look, textures } = await readPrefabLook(parts, path, dir)
			return { id: await keepLook(dir, textures), ...look }
		})
	}

	async model(id: string, path: string): Promise<string> {
		const kept = await this.open(id)
		if (![MODEL, MESH].some((kind) => kind.test(path)) || !kept.paths.has(path))
			throw new UserError("ファイルが見つかりません。", 404)
		return join(kept.path, path)
	}
}

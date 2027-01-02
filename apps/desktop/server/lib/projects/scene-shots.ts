import { stat } from "node:fs/promises"
import { join } from "node:path"
import { version } from "../../../package.json"
import { MESH, MODEL, PREFAB, type Portrait, type ProjectAvatar } from "../../../shared/types"
import { transaction } from "../db"
import { UserError } from "../errors"
import type { Library } from "../library"
import { NESTED_SIZE } from "../prefab-look"
import { readGuids } from "./files"
import { sourcesOf } from "./scene"
import { readSmall } from "./scene-parts"

const SCENE = /^Assets\/.*\.unity$/i
export const SCENE_SIZE = 64 * 1024 * 1024
const MAX_SCENES = 40
const MAX_DEPTH = 8
const MAX_KEPT = 2

export interface Place {
	id: string
	path: string
}
interface SceneFile {
	scene: string
	size: number
	at: number
}
export interface Found extends Pick<ProjectAvatar, "key" | "name" | "scene" | "active" | "saved"> {}
export interface Source {
	path: string
	guids: Map<string, string>
	paths: Set<string>
}

export async function readSource({ path }: Place): Promise<Source> {
	const guids = await readGuids(path, () => () => {})
	return { path, guids, paths: new Set(guids.values()) }
}

export async function scenesOf({ path, guids }: Source): Promise<SceneFile[]> {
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

export function newDescriber({ path, guids }: Source, isDescribed: (text: string) => boolean) {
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
	return async (own: boolean, sources: string[]) => {
		if (own) return true
		for (const guid of sources) if (await described(guid)) return true
		return false
	}
}

export abstract class SceneShots<Kept extends Source> {
	private readonly kept = new Map<string, Kept>()
	private readonly reading = new Map<string, Promise<Kept>>()

	constructor(
		protected readonly lib: Library,
		protected readonly find: (id: string) => Promise<Place>,
	) {}

	protected abstract read(place: Place): Promise<{ kept: Kept; found: Found[] }>

	async list(id: string): Promise<ProjectAvatar[]> {
		await this.refresh(id)
		return this.stored(id)
	}

	stored(id: string): ProjectAvatar[] {
		return this.lib
			.all(
				"SELECT key, name, scene, active, saved, picture, pictured, drawn_by, load FROM project_avatars WHERE project_id = ? ORDER BY position",
				id,
			)
			.map(({ active, pictured, drawn_by, load, ...row }) => ({
				...row,
				load: load && JSON.parse(load),
				active: !!active,
				world: row.key === row.scene,
				fresh: !!row.picture && pictured === row.saved && drawn_by === version,
			})) as ProjectAvatar[]
	}

	face(id: string): string | null {
		return (
			this.lib.one(
				`SELECT COALESCE(face, picture) image FROM project_avatars
        WHERE project_id = ? AND picture IS NOT NULL ORDER BY position LIMIT 1`,
				id,
			)?.image ?? null
		)
	}

	private images(id: string, key: string): (string | null)[] {
		const row = this.lib.one("SELECT picture, face FROM project_avatars WHERE project_id = ? AND key = ?", id, key)
		return row ? [row.picture, row.face] : []
	}

	private store({ id, path }: Place, found: Found[]): void {
		transaction(this.lib.db, () => {
			this.lib.run("INSERT INTO projects (id, path) VALUES (?, ?) ON CONFLICT(id) DO NOTHING", id, path)
			const keys = new Set(found.map(({ key }) => key))
			for (const { key } of this.stored(id)) {
				if (keys.has(key)) continue
				for (const image of this.images(id, key)) void this.lib.thumbnails.discard(image)
				this.lib.run("DELETE FROM project_avatars WHERE project_id = ? AND key = ?", id, key)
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

	async setPicture(id: string, key: string, saved: number, { image, face, load }: Portrait): Promise<void> {
		const before = this.images(id, key)
		if (!before.length) throw new UserError("アバターまたはワールドが見つかりません。", 404)
		const names: (string | null)[] = []
		let kept = false
		try {
			for (const data of [image, face]) names.push(await this.lib.thumbnails.save(data))
			kept = !!this.lib.run(
				"UPDATE project_avatars SET picture = ?, face = ?, load = ?, pictured = ?, drawn_by = ? WHERE project_id = ? AND key = ? AND picture IS ?",
				...names,
				load && JSON.stringify(load),
				saved,
				version,
				id,
				key,
				before[0]!,
			)
		} finally {
			for (const name of kept ? before : names) await this.lib.thumbnails.discard(name)
		}
	}

	protected async refresh(id: string): Promise<Kept> {
		const place = await this.find(id)
		const { kept, found } = await this.read(place)
		this.store(place, found)
		this.kept.delete(id)
		this.kept.set(id, kept)
		for (const old of this.kept.keys()) if (this.kept.size > MAX_KEPT) this.kept.delete(old)
		return kept
	}

	protected open(id: string): Promise<Kept> {
		const kept = this.kept.get(id)
		if (kept) return Promise.resolve(kept)
		const reading = this.reading.get(id) ?? this.refresh(id).finally(() => this.reading.delete(id))
		this.reading.set(id, reading)
		return reading
	}

	async model(id: string, path: string): Promise<string> {
		const kept = await this.open(id)
		if (![MODEL, MESH].some((kind) => kind.test(path)) || !kept.paths.has(path))
			throw new UserError("ファイルが見つかりません。", 404)
		return join(kept.path, path)
	}
}

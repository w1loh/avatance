import { basename, join } from "node:path"
import type { ProjectAvatar, WorldLook, WorldScene } from "../../../shared/types"
import { UserError } from "../errors"
import { isWorld } from "../prefab"
import { WORLD_LIMITS } from "../prefab-limits"
import { readPrefabLook } from "../prefab-look"
import { inTempDir, keepLook } from "../unity-assets"
import { sourcesOf } from "./scene"
import { readParts, readSmall } from "./scene-parts"
import { newDescriber, readSource, SCENE_SIZE, scenesOf, SceneShots, type Source } from "./scene-shots"

interface Kept extends Source {
	scenes: { scene: string; at: number }[]
}

const MISSING = "ワールドのシーンが見つかりません。再度開いてください。"

export class ProjectWorlds extends SceneShots<Kept> {
	async list(id: string): Promise<ProjectAvatar[]> {
		const place = await this.find(id)
		const source = await readSource(place)
		const described = newDescriber(source, isWorld)
		const kept: Kept = { ...source, scenes: [] }
		for (const { scene, at } of await scenesOf(source)) {
			const text = await readSmall(join(source.path, scene), SCENE_SIZE)
			if (await described(isWorld(text), sourcesOf(text))) kept.scenes.push({ scene, at: Math.floor(at) })
		}
		this.kept = kept
		const chosen = this.chosen(kept)
		this.store(
			place,
			chosen
				? [
						{
							key: chosen.scene,
							name: basename(chosen.scene, ".unity"),
							scene: chosen.scene,
							active: true,
							saved: chosen.at,
						},
					]
				: [],
		)
		return this.stored(id)
	}

	async scenes(id: string): Promise<WorldScene[]> {
		await this.list(id)
		const { scenes } = this.kept!
		const chosen = this.chosen(this.kept!)
		return scenes.map(({ scene }) => ({ scene, chosen: scene === chosen?.scene }))
	}

	async choose(id: string, scene: string): Promise<void> {
		const { scenes } = await this.open(id)
		if (!scenes.some((s) => s.scene === scene)) throw new UserError(MISSING, 404)
		this.lib.run("UPDATE projects SET scene = ? WHERE id = ?", scene, id)
		await this.list(id)
	}

	async look(id: string, scene: string): Promise<WorldLook> {
		const kept = await this.open(id)
		if (!kept.scenes.some((s) => s.scene === scene)) throw new UserError(MISSING, 404)
		const path = `${scene}.prefab`
		const text = await readSmall(join(kept.path, scene), SCENE_SIZE)
		const parts = await readParts(kept.path, kept.guids, { path, text }, true)
		return inTempDir(this.lib, async (dir) => {
			const { look, textures, spawn } = await readPrefabLook(parts, path, dir, WORLD_LIMITS)
			return { id: await keepLook(dir, textures), ...look, spawn }
		})
	}

	private chosen({ project, scenes }: Kept): Kept["scenes"][number] | undefined {
		const scene = this.lib.one("SELECT scene FROM projects WHERE id = ?", project)?.scene
		return scenes.find((s) => s.scene === scene) ?? scenes[0]
	}
}

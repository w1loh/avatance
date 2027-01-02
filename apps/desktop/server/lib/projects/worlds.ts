import { basename, join } from "node:path"
import type { WorldLook, WorldScene } from "../../../shared/types"
import { UserError } from "../errors"
import { isWorld } from "../prefab"
import { WORLD_LIMITS } from "../prefab-limits"
import { readPrefabLook } from "../prefab-look"
import { inTempDir, keepLook } from "../unity-assets"
import { sourcesOf } from "./scene"
import { readParts, readSmall } from "./scene-parts"
import {
	newDescriber,
	readSource,
	SCENE_SIZE,
	scenesOf,
	SceneShots,
	type Found,
	type Place,
	type Source,
} from "./scene-shots"

interface Kept extends Source {
	scenes: { scene: string; at: number }[]
}

const MISSING = "ワールドのシーンが見つかりません。再度開いてください。"

export class ProjectWorlds extends SceneShots<Kept> {
	protected async read(place: Place) {
		const source = await readSource(place)
		const described = newDescriber(source, isWorld)
		const kept: Kept = { ...source, scenes: [] }
		for (const { scene, at } of await scenesOf(source)) {
			const text = await readSmall(join(source.path, scene), SCENE_SIZE)
			if (await described(isWorld(text), sourcesOf(text))) kept.scenes.push({ scene, at: Math.floor(at) })
		}
		const chosen = this.chosen(place.id, kept)
		const found: Found[] = chosen
			? [
					{
						key: chosen.scene,
						name: basename(chosen.scene, ".unity"),
						scene: chosen.scene,
						active: true,
						saved: chosen.at,
					},
				]
			: []
		return { kept, found }
	}

	async scenes(id: string): Promise<WorldScene[]> {
		const kept = await this.refresh(id)
		const chosen = this.chosen(id, kept)
		return kept.scenes.map(({ scene }) => ({ scene, chosen: scene === chosen?.scene }))
	}

	async choose(id: string, scene: string): Promise<void> {
		await this.openScene(id, scene)
		this.lib.run("UPDATE projects SET scene = ? WHERE id = ?", scene, id)
		await this.refresh(id)
	}

	async look(id: string, scene: string): Promise<WorldLook> {
		const kept = await this.openScene(id, scene)
		const path = `${scene}.prefab`
		const text = await readSmall(join(kept.path, scene), SCENE_SIZE)
		const parts = await readParts(kept.path, kept.guids, { path, text }, true)
		return inTempDir(this.lib, async (dir) => {
			const { look, textures, spawn } = await readPrefabLook(parts, path, dir, WORLD_LIMITS)
			return { id: await keepLook(dir, textures), ...look, spawn }
		})
	}

	private async openScene(id: string, scene: string): Promise<Kept> {
		const kept = await this.open(id)
		if (!kept.scenes.some((s) => s.scene === scene)) throw new UserError(MISSING, 404)
		return kept
	}

	private chosen(id: string, { scenes }: Kept): Kept["scenes"][number] | undefined {
		const scene = this.lib.one("SELECT scene FROM projects WHERE id = ?", id)?.scene
		return scenes.find((s) => s.scene === scene) ?? scenes[0]
	}
}

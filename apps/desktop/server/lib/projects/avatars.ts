import { stat } from "node:fs/promises"
import { join } from "node:path"
import type { PrefabLook, ProjectAvatar } from "../../../shared/types"
import { UserError } from "../errors"
import { readPrefabLook } from "../prefab-look"
import { inTempDir, keepLook } from "../unity-assets"
import { isDescribed, sceneRoots, type SceneRoot } from "./scene"
import { readParts, readSmall } from "./scene-parts"
import { newDescriber, readSource, SCENE_SIZE, scenesOf, SceneShots, type Found, type Source } from "./scene-shots"

interface Kept extends Source {
	roots: Map<string, SceneRoot>
}

export class ProjectAvatars extends SceneShots<Kept> {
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

	async list(id: string): Promise<ProjectAvatar[]> {
		const place = await this.find(id)
		const kept: Kept = { ...(await readSource(place)), roots: new Map() }
		const isAvatar = newDescriber(kept, isDescribed)
		const avatars: Found[] = []
		for (const { scene, at } of await scenesOf(kept)) {
			for (const root of sceneRoots(await readSmall(join(kept.path, scene), SCENE_SIZE))) {
				if (!(await isAvatar(root.described, root.sources))) continue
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
}

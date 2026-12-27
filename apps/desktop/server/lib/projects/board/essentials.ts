import { createReadStream } from "node:fs"
import { access, readdir } from "node:fs/promises"
import { join } from "node:path"
import { UserError } from "../../errors"
import type { PackageSource } from "../../unitypackage"

const SHADER = "Assets/TextMesh Pro/Shaders/TMP_SDF-Mobile.shader"
const RESOURCES = "Package Resources/TMP Essential Resources.unitypackage"
const HOLDERS = /^com\.unity\.(textmeshpro|ugui)@/

const exists = (path: string) =>
	access(path).then(
		() => true,
		() => false,
	)

export async function essentials(root: string): Promise<PackageSource[]> {
	if (await exists(join(root, SHADER))) return []
	const cache = join(root, "Library", "PackageCache")
	const holders = (await readdir(cache).catch(() => [])).filter((name) => HOLDERS.test(name))
	for (const holder of holders) {
		const path = join(cache, holder, RESOURCES)
		if (await exists(path)) return [(use) => use(createReadStream(path))]
	}
	throw new UserError(
		"TextMesh Pro の必須リソースがありません。Unity の「Window」→「TextMeshPro」→「Import TMP Essential Resources」を実行してください。",
	)
}

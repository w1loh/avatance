import { constants } from "node:fs"
import { copyFile, mkdir, readdir, readFile, rm, rmdir, stat } from "node:fs/promises"
import { dirname, join } from "node:path"
import type { ProjectReference, RemoveResult } from "../../../shared/types"
import { UserError } from "../errors"
import type { Library } from "../library"
import { backupFolder, escapes } from "../placement"
import { each } from "../pool"
import type { ProgressLog } from "../progress"
import { READERS, walkAssets } from "./files"

const YAML =
	/\.(unity|prefab|mat|asset|controller|overridecontroller|anim|mask|playable|physicmaterial|physicsmaterial2d|lighting|rendertexture|flare|spriteatlas|terrainlayer|mixer|guiskin|fontsettings|cubemap|brush|signal|preset|meta)$/i
const LIMIT = 256 * 1024 * 1024

interface Target {
	name: string
	path: string
}
interface Host {
	closed: (id: string) => Promise<void>
	run: <T>(id: string, work: (place: Target, progress: ProgressLog) => Promise<T>) => Promise<T>
}

export class Remover {
	constructor(
		private readonly lib: Library,
		private readonly host: Host,
	) {}

	private owned(id: string, packageId: string): { path: string; guid: string }[] {
		const rows = this.lib.all(
			"SELECT path, guid FROM project_assets WHERE project_id = ? AND package_id = ? AND state <> 'missing'",
			id,
			packageId,
		) as { path: string; guid: string }[]
		if (!rows.length) throw new UserError("削除対象のファイルがありません。", 404)
		return rows
	}

	async references(id: string, packageId: string): Promise<ProjectReference[]> {
		const rows = this.owned(id, packageId)
		return this.host.run(id, async (place, progress) => {
			const root = join(place.path, "Assets")
			const guids = new Set(rows.map((r) => r.guid))
			const own = new Set(rows.flatMap((r) => [r.path, `${r.path}.meta`]))
			const paths = (await walkAssets(root)).filter((p) => YAML.test(p) && !own.has(p))
			progress.stage("参照を確認", 0, 100, paths.length)
			const found: ProjectReference[] = []
			await each(paths, READERS, async (path) => {
				const file = join(root, path)
				const info = await stat(file).catch(() => null)
				const text = info && info.size <= LIMIT ? await readFile(file, "utf8").catch(() => "") : ""
				progress.advance(1)
				if (!path.endsWith(".meta") && !text.startsWith("%YAML")) return
				let count = 0
				for (const [, guid] of text.matchAll(/guid: ?([0-9a-f]{32})/g)) if (guids.has(guid!)) count++
				if (count) found.push({ path, count })
			})
			return found.sort((a, b) => a.path.localeCompare(b.path, "ja", { numeric: true }))
		})
	}

	async remove(id: string, packageId: string): Promise<RemoveResult> {
		const rows = this.owned(id, packageId)
		await this.host.closed(id)
		return this.host.run(id, async (place, progress) => {
			await this.host.closed(id)
			const root = join(place.path, "Assets")
			for (const { path } of rows)
				if (await escapes(place.path, `Assets/${path}`))
					throw new UserError("プロジェクトの外を指すファイルは削除できません。", 409)
			const backup = backupFolder(this.lib.dataDir, place.name)
			const move = async (path: string) => {
				const from = join(root, path)
				if (!(await stat(from).catch(() => null))?.isFile()) return false
				const to = join(backup, "Assets", path)
				await mkdir(dirname(to), { recursive: true })
				await copyFile(from, to, constants.COPYFILE_EXCL)
				await rm(from)
				return true
			}
			progress.stage("ファイルを削除", 0, 100, rows.length)
			let removed = 0
			const dirs = new Set<string>()
			try {
				for (const { path } of rows) {
					if (await move(path)) removed++
					await move(`${path}.meta`)
					for (let dir = dirname(path); dir !== "."; dir = dirname(dir)) dirs.add(dir)
					progress.advance(1)
					progress.log(path)
				}
				for (const dir of [...dirs].sort((a, b) => b.split("/").length - a.split("/").length)) {
					const entries = await readdir(join(root, dir)).catch(() => null)
					if (!entries || entries.length) continue
					await rmdir(join(root, dir))
					await move(`${dir}.meta`)
				}
			} catch (error) {
				if (error instanceof UserError) throw error
				throw new UserError("ファイルの削除に失敗しました。ファイルの使用状況を確認してください。", 507)
			}
			return { removed, backup }
		})
	}
}

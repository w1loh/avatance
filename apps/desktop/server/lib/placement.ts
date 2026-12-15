import { existsSync } from "node:fs"
import {
	constants,
	copyFile,
	lstat,
	mkdir,
	open,
	readFile,
	realpath,
	rm,
	rmdir,
	stat,
	statfs,
	writeFile,
} from "node:fs/promises"
import { basename, dirname, join, relative } from "node:path"
import type { InstallItem } from "../../shared/types"
import { safePath } from "./archive"
import { UserError } from "./errors"
import { windowsSafeName } from "./paths"
import { hashFile } from "./store"
import { now } from "./time"
import { metaGuid, type UnityAsset } from "./unitypackage"

export interface Placement extends InstallItem {
	guid: string
	source: string | null
	meta: string | null
	metaFile?: string | null
	size: number
}

const lower = (path: string) => path.toLowerCase()

export async function isLocked(project: string): Promise<boolean> {
	try {
		await (await open(join(project, "Temp", "UnityLockfile"), "r+")).close()
		return false
	} catch (error) {
		return (error as NodeJS.ErrnoException).code !== "ENOENT"
	}
}

export const backupFolder = (dataDir: string, project: string): string =>
	join(dataDir, "backups", "projects", `${now().slice(0, 19).replaceAll(":", "-")} ${project}`)

export async function escapes(project: string, path: string): Promise<boolean> {
	const root = await realpath(project)
	let at = join(project, path)
	while (!(await lstat(at).catch(() => null))) at = dirname(at)
	return lower(await realpath(at)) !== lower(join(root, relative(project, at)))
}

export async function planPlacement(
	project: string,
	assets: UnityAsset[],
	here: Map<string, string>,
	isOld: (guid: string, sha256: string) => boolean,
	onRead: (size: number) => void,
): Promise<Placement[]> {
	const paths = new Map([...here].map(([guid, path]) => [lower(path), guid]))
	const taken = new Set<string>()
	const result: Placement[] = []
	for (const asset of assets) {
		const { guid, pathname, assetFile, assetHash, assetSize = 0, metaFile } = asset
		let path: string
		try {
			path = safePath(pathname.replace(/\/+$/, ""))
		} catch {
			throw new UserError("安全に配置不可能な名前の素材を含んでいます。")
		}
		if (!path.startsWith("Assets/")) {
			if (path === "Assets") continue
			throw new UserError("Assets 以外への配置が必要な素材のため、直接の導入は不可能です。")
		}
		const kept = metaFile && metaGuid(await readFile(metaFile, "utf8")) === guid ? metaFile : null
		const base = {
			guid,
			source: assetFile ?? null,
			size: assetSize,
			metaFile: kept,
			meta: kept ? null : `fileFormatVersion: 2\nguid: ${guid}\n${assetFile ? "" : "folderAsset: yes\n"}`,
		}
		const known = here.get(guid)
		if (known?.startsWith("Packages/")) {
			if (assetFile) result.push({ ...base, path: known, kind: "managed" })
			continue
		}
		if (known) {
			if (!assetFile) continue
			const target = join(project, known)
			if (!existsSync(target)) {
				result.push({ ...base, path: known, meta: null, metaFile: null, kind: "add" })
				continue
			}
			const sha256 = await hashFile(target, onRead)
			result.push({
				...base,
				path: known,
				kind: sha256 === assetHash ? "same" : isOld(guid, sha256) ? "old" : "edited",
			})
			continue
		}
		const found = await lstat(join(project, path)).catch(() => null)
		if (!assetFile) {
			if (!found) result.push({ ...base, path, kind: (await escapes(project, path)) ? "conflict" : "folder" })
			else if (!found.isDirectory()) result.push({ ...base, path, kind: "conflict" })
			continue
		}
		const clash =
			!!found ||
			paths.has(lower(path)) ||
			taken.has(lower(path)) ||
			existsSync(join(project, `${path}.meta`)) ||
			(await escapes(project, path))
		taken.add(lower(path))
		result.push({ ...base, path, kind: clash ? "conflict" : "add" })
	}
	return result
}

export async function place(
	project: string,
	items: Placement[],
	replace: (item: Placement) => boolean,
	backup: string,
	onWrite: (item: Placement) => void,
): Promise<{ added: number; replaced: number }> {
	const adds = items.filter((i) => i.kind === "add" || i.kind === "folder")
	const changes = items.filter((i) => (i.kind === "old" || i.kind === "edited") && replace(i))
	if (items.some((i) => i.kind === "conflict"))
		throw new UserError("同じ場所に別の素材があるため、導入は不可能です。", 409)
	const free = await statfs(project)
	if ([...adds, ...changes].reduce((n, i) => n + i.size, 0) * 1.05 > free.bavail * free.bsize)
		throw new UserError("導入先のドライブの空き容量が不足しています。", 507)

	const files: string[] = []
	const folders: string[] = []
	const replaced: { from: string; to: string }[] = []
	const makeDir = async (path: string) => {
		for (let at = path; !existsSync(at); at = dirname(at)) folders.push(at)
		await mkdir(path, { recursive: true })
	}
	const add = async (path: string, write: () => Promise<void>) => {
		if (existsSync(path)) throw new UserError("導入中にプロジェクトの内容が変更されました。", 409)
		files.push(path)
		await write().catch((error) => {
			if (error.code === "EEXIST") files.pop()
			throw error
		})
	}
	try {
		for (const item of adds) {
			const target = join(project, item.path)
			await makeDir(item.kind === "folder" ? target : dirname(target))
			if (item.source) await add(target, () => copyFile(item.source!, target, constants.COPYFILE_EXCL))
			if ((item.metaFile || item.meta) && !existsSync(`${target}.meta`)) {
				await add(`${target}.meta`, () =>
					item.metaFile
						? copyFile(item.metaFile, `${target}.meta`, constants.COPYFILE_EXCL)
						: writeFile(`${target}.meta`, item.meta!, { flag: "wx" }),
				)
			}
			onWrite(item)
		}
		for (const item of changes) {
			const target = join(project, item.path)
			const saved = join(backup, item.path)
			await mkdir(dirname(saved), { recursive: true })
			await copyFile(target, saved, constants.COPYFILE_EXCL)
			replaced.push({ from: saved, to: target })
			await copyFile(item.source!, target)
			onWrite(item)
		}
	} catch (error) {
		let restored = true
		for (const { from, to } of replaced)
			await copyFile(from, to).catch(() => {
				restored = false
			})
		for (const path of files.reverse())
			await rm(path, { force: true }).catch(() => {
				restored = false
			})
		for (const path of [...new Set(folders)].sort((a, b) => b.length - a.length)) await rmdir(path).catch(() => {})
		if (!restored)
			throw new UserError(
				"導入に失敗し、一部のファイルを元の状態に復元できませんでした。プロジェクトの内容を確認してください。",
				500,
			)
		if (error instanceof UserError) throw error
		throw new UserError(
			"プロジェクトへの書き込みに失敗したため、元の状態に戻しました。空き容量と、ファイルの使用状況を確認してください。",
			507,
		)
	}
	return { added: adds.filter((i) => i.kind === "add").length, replaced: changes.length }
}

export function assetPath(folder: string, path: string): string {
	const clean = (name: string) => windowsSafeName(name.trim().replace(/[. ~]+$/, ""), "")
	return ["Assets", "Avatance", ...[folder.slice(0, 80), ...path.split("/")].map(clean).filter(Boolean)].join("/")
}

export async function placeAsset(
	project: string,
	source: string,
	to: string,
	meta: string | null,
	overwrite: boolean,
	dataDir: string,
): Promise<"added" | "replaced" | "same" | "differs"> {
	if (!(await stat(join(project, "Assets")).catch(() => null))?.isDirectory())
		throw new UserError("プロジェクトの Assets フォルダが見つかりません。", 404)
	if (await escapes(project, to)) throw new UserError("プロジェクトの外を指す場所のため、配置は不可能です。", 409)
	const target = join(project, to)
	const exists = existsSync(target)
	if (exists) {
		if ((await hashFile(target)) === (await hashFile(source))) return "same"
		if (!overwrite) return "differs"
	}
	try {
		if (exists) {
			const saved = join(backupFolder(dataDir, basename(project)), to)
			await mkdir(dirname(saved), { recursive: true })
			await copyFile(target, saved, constants.COPYFILE_EXCL)
		}
		await mkdir(dirname(target), { recursive: true })
		if (!exists && metaGuid(meta))
			await writeFile(`${target}.meta`, meta!, { flag: "wx" }).catch((error) => {
				if (error.code !== "EEXIST") throw error
			})
		await copyFile(source, target, exists ? 0 : constants.COPYFILE_EXCL)
	} catch {
		throw new UserError(
			"プロジェクトへの書き込みに失敗しました。空き容量と、ファイルの使用状況を確認してください。",
			507,
		)
	}
	return exists ? "replaced" : "added"
}

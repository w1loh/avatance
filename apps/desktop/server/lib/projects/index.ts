import { existsSync } from "node:fs"
import { readFile, stat } from "node:fs/promises"
import { isAbsolute, join, resolve } from "node:path"
import {
	type BuildProgress,
	type CreditExtra,
	type InstallCheck,
	type PortraitOffer,
	type ProjectDetail,
	type ProjectFile,
	type ProjectItem,
	type ProjectKind,
	type ProjectSummary,
	type ProjectUpdate,
	type ProjectUse,
	type UnityProject,
} from "../../../shared/types"
import { UserError } from "../errors"
import { sha256 } from "../hash"
import type { Library } from "../library"
import { LISTED } from "../library/rules"
import { isDrivePath } from "../paths"
import { isLocked } from "../placement"
import { NO_PROGRESS, ProgressLog } from "../progress"
import { ProjectAvatars } from "./avatars"
import { readObject, readPackages } from "./files"
import { Installer } from "./installer"
import { ItemBuilder } from "./items"
import type { Scan } from "./judge"
import { alcomProjects } from "./listed"
import { Overview } from "./overview"
import { precheck, type ReleaseRef } from "./precheck"
import type { Entry } from "./programs"
import { Remover } from "./remover"
import { Scanner } from "./scanner"
import { Watcher } from "./watcher"

export interface Editors {
	find: () => Promise<Map<string, string>>
	launch: (exe: string, args: string[]) => void
}
const NO_EDITORS: Editors = { find: async () => new Map(), launch: () => {} }

interface ProjectMarks {
	favorite?: boolean
	note?: string
	extras?: CreditExtra[]
}

interface Place {
	id: string
	name: string
	path: string
	manual: boolean
	alcom: boolean
	running: boolean
}

async function kindOf(path: string): Promise<ProjectKind> {
	const manifest = await readObject(join(path, "Packages", "vpm-manifest.json"))
	const names = new Set(["locked", "dependencies"].flatMap((key) => Object.keys(manifest?.[key] ?? {})))
	return names.has("com.vrchat.avatars") ? "avatar" : names.has("com.vrchat.worlds") ? "world" : null
}

const TOUCHED = ["Assets", "Packages", "ProjectSettings", "Library"]

async function datesOf(path: string): Promise<{ createdAt: string | null; modifiedAt: string | null }> {
	const root = await stat(path).catch(() => null)
	const times = await Promise.all(
		TOUCHED.map((name) =>
			stat(join(path, name)).then(
				(s) => s.mtimeMs,
				() => 0,
			),
		),
	)
	const latest = Math.max(root?.mtimeMs ?? 0, ...times)
	return {
		createdAt: root ? new Date(root.birthtimeMs || root.ctimeMs).toISOString() : null,
		modifiedAt: latest ? new Date(latest).toISOString() : null,
	}
}

const projectKey = (path: string) =>
	resolve(path)
		.replace(/[\\/]+$/, "")
		.toLowerCase()
export const projectId = (path: string) => sha256(projectKey(path)).slice(0, 16)

export class Projects {
	readonly installer: Installer
	readonly remover: Remover
	readonly avatars: ProjectAvatars
	private readonly scanner: Scanner
	private readonly builder: ItemBuilder
	readonly overview: Overview
	private readonly jobs = new Map<string, { progress: ProgressLog; done: Promise<unknown> }>()
	private readonly errors = new Map<string, string>()
	private queue: Promise<unknown> = Promise.resolve()
	private running: UnityProject[] = []
	private readonly waiting = new Set<string>()
	private total = 0
	readonly watcher = new Watcher((id) => this.start(id).catch(() => {}))

	constructor(
		private readonly lib: Library,
		private readonly alcomDir: string,
		private readonly findRunning: () => Promise<UnityProject[] | null>,
		private readonly editors: Editors = NO_EDITORS,
	) {
		this.scanner = new Scanner(lib)
		this.builder = new ItemBuilder(lib)
		this.overview = new Overview(lib, this.builder)
		this.installer = new Installer(lib, this)
		this.remover = new Remover(lib, this)
		this.avatars = new ProjectAvatars(lib, (id) => this.find(id))
	}

	get busy(): boolean {
		return this.jobs.size > 0
	}

	async refreshRunning(): Promise<UnityProject[] | null> {
		const found = await this.findRunning()
		this.running = found?.filter((p) => isAbsolute(p.path)) ?? []
		return found
	}

	private async places(): Promise<{ places: Place[]; error: string | null }> {
		const places = new Map<string, Place>()
		const add = (path: string, change: Partial<Place>) => {
			const id = projectId(path)
			places.set(id, {
				id,
				name: resolve(path).split(/[\\/]/).pop()!,
				path: resolve(path),
				manual: false,
				alcom: false,
				running: false,
				...places.get(id),
				...change,
			})
		}
		const { paths, error } = await alcomProjects(this.alcomDir)
		for (const path of paths) add(path, { alcom: true })
		for (const { path } of this.lib.all("SELECT path FROM projects WHERE manual = 1")) add(path, { manual: true })
		for (const { path } of this.running) add(path, { running: true })
		return {
			places: [...places.values()].sort((a, b) => a.name.localeCompare(b.name, "ja", { numeric: true })),
			error,
		}
	}

	async find(id: string): Promise<Place> {
		const place = (await this.places()).places.find((p) => p.id === id)
		if (!place) throw new UserError("プロジェクトが見つかりません。", 404)
		return place
	}

	private scannedAt(id: string): string | null {
		return this.lib.one("SELECT scanned_at FROM projects WHERE id = ? AND scan IS NOT NULL", id)?.scanned_at ?? null
	}

	private saved(id: string): { scan: Scan; scannedAt: string } | null {
		const row = this.lib.one("SELECT scan, scanned_at FROM projects WHERE id = ? AND scan IS NOT NULL", id)
		return row ? { scan: JSON.parse(row.scan), scannedAt: row.scanned_at } : null
	}

	private counts(): Map<string, number> {
		return new Map(
			this.lib
				.all(`SELECT i.project_id, COUNT(*) n FROM project_items i JOIN projects pr ON pr.id = i.project_id
        WHERE NOT (i.place = 'assets' AND EXISTS (SELECT 1 FROM json_each(pr.mistaken) WHERE value = i.package_id)) AND (
        EXISTS (SELECT 1 FROM packages p JOIN products d ON d.id = p.product_id WHERE ${LISTED}
          AND (i.place = 'assets' AND p.id = i.package_id OR i.place = 'packages' AND p.vpm_name = i.package_id))
        OR EXISTS (SELECT 1 FROM indexes x JOIN products d ON d.id = x.product_id WHERE x.package_id = i.package_id AND ${LISTED}))
        GROUP BY i.project_id`)
				.map((row) => [row.project_id as string, row.n as number]),
		)
	}

	private async summary(place: Place, counts = this.counts()): Promise<ProjectSummary> {
		const version = await readFile(join(place.path, "ProjectSettings", "ProjectVersion.txt"), "utf8").catch(
			() => "",
		)
		const row = this.lib.one(
			"SELECT scanned_at, scan IS NOT NULL scanned, favorite, note, cover FROM projects WHERE id = ?",
			place.id,
		)
		const scannedAt: string | null = row?.scanned ? row.scanned_at : null
		const overview = scannedAt ? this.overview.of(place.id) : null
		return {
			...place,
			unity: version.match(/^m_EditorVersion:\s*(\S+)/m)?.[1] ?? "",
			kind: await kindOf(place.path),
			...(await datesOf(place.path)),
			missing: !existsSync(join(place.path, "Assets")),
			scannedAt,
			count: scannedAt ? (counts.get(place.id) ?? 0) : null,
			updates: overview?.updates.length ?? null,
			avatars: overview?.avatars ?? [],
			thumbnail: row?.cover ?? this.avatars.face(place.id),
			covered: !!row?.cover,
			favorite: !!row?.favorite,
			note: row?.note ?? "",
			busy: this.jobs.has(place.id),
		}
	}

	async list(): Promise<{ projects: ProjectSummary[]; error: string | null }> {
		const { places, error } = await this.places()
		const counts = this.counts()
		return { projects: await Promise.all(places.map((p) => this.summary(p, counts))), error }
	}

	async add(path: string): Promise<string> {
		const root = resolve(path)
		if (!isDrivePath(path)) throw new UserError("ドライブ名から始まる場所を入力してください。")
		const folders = await Promise.all(
			["Assets", "ProjectSettings"].map((name) => stat(join(root, name)).catch(() => null)),
		)
		if (!folders.every((f) => f?.isDirectory()))
			throw new UserError(
				"Unity のプロジェクトではありません。「Assets」と「ProjectSettings」のあるフォルダを指定してください。",
			)
		const id = projectId(root)
		this.lib.run(
			"INSERT INTO projects (id, path, manual) VALUES (?, ?, 1) ON CONFLICT(id) DO UPDATE SET manual = 1",
			id,
			root,
		)
		return id
	}

	private async ensure(id: string): Promise<void> {
		const { path } = await this.find(id)
		this.lib.run("INSERT INTO projects (id, path) VALUES (?, ?) ON CONFLICT(id) DO NOTHING", id, path)
	}

	async setCover(id: string, image: string | null): Promise<void> {
		await this.ensure(id)
		const name = await this.lib.thumbnails.save(image)
		const before = this.lib.one("SELECT cover FROM projects WHERE id = ?", id)!.cover
		this.lib.run("UPDATE projects SET cover = ? WHERE id = ?", name, id)
		await this.lib.thumbnails.discard(before)
	}

	async mark(id: string, change: ProjectMarks): Promise<void> {
		await this.ensure(id)
		if (change.favorite !== undefined)
			this.lib.run("UPDATE projects SET favorite = ? WHERE id = ?", Number(change.favorite), id)
		if (change.note !== undefined) this.lib.run("UPDATE projects SET note = ? WHERE id = ?", change.note, id)
		if (change.extras !== undefined)
			this.lib.run("UPDATE projects SET credit_extras = ? WHERE id = ?", JSON.stringify(change.extras), id)
	}

	setMistaken(id: string, packageIds: string[], on: boolean): void {
		const row = this.lib.one("SELECT mistaken FROM projects WHERE id = ?", id)
		if (!row) {
			if (on) throw new UserError("プロジェクトが見つかりません。", 404)
			return
		}
		const marked = new Set<string>(JSON.parse(row.mistaken))
		for (const packageId of packageIds)
			if (on) marked.add(packageId)
			else marked.delete(packageId)
		const next = JSON.stringify([...marked])
		if (next !== row.mistaken) this.lib.run("UPDATE projects SET mistaken = ? WHERE id = ?", next, id)
	}

	extras(id: string): CreditExtra[] {
		return JSON.parse(this.lib.one("SELECT credit_extras FROM projects WHERE id = ?", id)?.credit_extras ?? "[]")
	}

	remove(id: string): void {
		if (!this.lib.run("UPDATE projects SET manual = 0 WHERE id = ? AND manual = 1", id))
			throw new UserError("手動で追加したプロジェクトのみ、一覧からの除外が可能です。", 409)
		this.unwatch(id)
	}

	async detail(id: string): Promise<ProjectDetail> {
		const place = await this.find(id)
		const saved = this.saved(id)
		const overview = this.overview.of(id)
		const known = new Set(
			saved?.scan.packages
				.filter(
					({ name }) =>
						this.builder.packageRow("p.vpm_name = ?", name) ||
						this.lib.one("SELECT 1 FROM indexes WHERE package_id = ?", name),
				)
				.map((p) => p.name),
		)
		return {
			project: await this.summary(place),
			items: overview?.items ?? [],
			packages: saved?.scan.packages.filter((p) => !known.has(p.name)) ?? [],
			unknown: saved?.scan.unknown ?? [],
			placed: saved?.scan.placed ?? [],
			avatars: this.avatars.stored(id),
			mistaken: overview?.mistaken.map(({ packageId, name }) => ({ packageId, name })) ?? [],
			shared: saved?.scan.shared ?? 0,
			error: this.errors.get(id) ?? null,
			scanning: this.jobs.has(id),
		}
	}

	used(id: string): ProjectItem[] {
		return this.overview.of(id)?.all ?? []
	}

	async check(id: string, refs: ReleaseRef[], entries: Entry[] = []): Promise<InstallCheck> {
		const { path } = await this.find(id)
		const installed = new Map((await readPackages(path)).map((p) => [p.name, p.version]))
		return precheck({ lib: this.lib, builder: this.builder, items: this.used(id), installed }, refs, entries)
	}

	files(id: string, packageId: string): ProjectFile[] {
		return this.lib.all(
			"SELECT path, guid, size, state FROM project_assets WHERE project_id = ? AND package_id = ? ORDER BY path",
			id,
			packageId,
		) as ProjectFile[]
	}

	async uses(productId: string): Promise<ProjectUse[]> {
		const found = await Promise.all(
			(await this.scanned()).map(async ({ place, overview }) => {
				const items = overview.all.filter((i) => i.productId === productId)
				if (!items.length) return []
				const kind = await kindOf(place.path)
				const scannedAt = this.scannedAt(place.id)!
				return items.map((i) => ({
					id: place.id,
					name: place.name,
					kind,
					packageName: i.packageName,
					versions: i.versions,
					place: i.place,
					state: i.state,
					migrated: i.migrated,
					scannedAt,
				}))
			}),
		)
		return found.flat()
	}

	private async scanned() {
		const { places } = await this.places()
		return places.flatMap((place) => {
			const overview = this.overview.of(place.id)
			return overview ? [{ place, overview }] : []
		})
	}

	async usage(): Promise<Record<string, string[]>> {
		const usage: Record<string, string[]> = {}
		for (const { place, overview } of await this.scanned())
			for (const id of new Set(overview.items.map((i) => i.productId))) (usage[id] ??= []).push(place.name)
		return usage
	}

	async updates(): Promise<ProjectUpdate[]> {
		return (await this.scanned()).flatMap(({ place, overview }) =>
			overview.updates.map((item) => ({ projectId: place.id, projectName: place.name, item })),
		)
	}

	progress(id: string, after: number): BuildProgress {
		return this.jobs.get(id)?.progress.read(after) ?? NO_PROGRESS
	}

	async run<T>(id: string, work: (place: Place, progress: ProgressLog) => Promise<T>): Promise<T> {
		const place = await this.find(id)
		while (this.jobs.has(id)) await this.jobs.get(id)!.done.catch(() => {})
		const progress = new ProgressLog()
		const job = { progress, done: Promise.resolve() as Promise<unknown> }
		const done = this.queue
			.then(() => work(place, progress))
			.finally(() => {
				if (this.jobs.get(id) === job) this.jobs.delete(id)
			})
		job.done = done
		this.jobs.set(id, job)
		this.queue = done.catch(() => {})
		return done
	}

	async start(id: string): Promise<void> {
		await this.find(id)
		if (this.jobs.has(id)) return
		this.errors.delete(id)
		await this.run(id, async (place, progress) => {
			await this.scanner.scan(place, progress)
			if ((await kindOf(place.path)) === "world") return
			progress.stage("シーンのアバターを確認", 100, 100, 1)
			await this.avatars.list(id).catch(() => {})
		}).catch((error) => {
			this.errors.set(id, error instanceof UserError ? error.message : "照合に失敗しました。")
			if (!(error instanceof UserError)) throw error
		})
	}

	async startAll(): Promise<number> {
		const { places } = await this.places()
		const targets = places.filter((p) => existsSync(join(p.path, "Assets")) && !this.jobs.has(p.id))
		this.avatars.retry()
		this.waiting.clear()
		this.total = targets.length
		for (const { id } of targets) {
			this.waiting.add(id)
			this.start(id)
				.catch(() => {})
				.finally(() => this.waiting.delete(id))
		}
		return targets.length
	}

	private async isResting(): Promise<boolean> {
		return !this.busy && (await this.refreshRunning())?.length === 0
	}

	private async present(): Promise<string[]> {
		const { places } = await this.places()
		return places.filter((p) => existsSync(join(p.path, "Assets"))).map((p) => p.id)
	}

	async hasUndrawn(): Promise<boolean> {
		return !this.busy && this.avatars.lacks(await this.present())
	}

	async offerPortrait(hurry: boolean): Promise<PortraitOffer> {
		const ready = hurry ? !this.busy && !this.waiting.size : await this.isResting()
		const scan = this.waiting.size ? this.batch() : null
		return { target: null, left: 0, ...(ready && this.avatars.offer(await this.present())), scan }
	}

	private batch(): NonNullable<PortraitOffer["scan"]> {
		const parts = [...this.waiting].map((id) => this.progress(id, 0).percent)
		const done = this.total - this.waiting.size
		return { done, total: this.total, percent: (done * 100 + Math.max(0, ...parts)) / this.total }
	}

	async startIdle(stale: number): Promise<boolean> {
		if (!(await this.isResting())) return false
		const { projects } = await this.list()
		const next = projects
			.filter((p) => !p.missing && (!p.scannedAt || Date.now() - Date.parse(p.scannedAt) > stale))
			.sort((a, b) => (a.scannedAt ?? "").localeCompare(b.scannedAt ?? ""))[0]
		if (!next) return false
		await this.start(next.id)
		return true
	}

	async watch(id: string): Promise<{ scanning: boolean; scannedAt: string | null }> {
		const place = await this.find(id)
		this.watcher.keep(id, join(place.path, "Assets"))
		return { scanning: this.jobs.has(id), scannedAt: this.scannedAt(id) }
	}

	unwatch(id?: string): void {
		this.watcher.stop(id)
	}

	async state(id: string): Promise<"closed" | "open" | "crowded"> {
		const found = await this.refreshRunning()
		const place = await this.find(id)
		if (!found || found.some((p) => !isAbsolute(p.path)))
			throw new UserError(
				"起動中の Unity のプロジェクトを特定できないため、導入は不可能です。Unity を終了してから再度実行してください。",
				409,
			)
		if (place.running) return found.length > 1 ? "crowded" : "open"
		if (await isLocked(place.path))
			throw new UserError("プロジェクトは使用中です。Unity を終了してから再度実行してください。", 409)
		return "closed"
	}

	async openUnity(id: string): Promise<{ version: string }> {
		await this.refreshRunning()
		const place = await this.find(id)
		const { unity: version, missing } = await this.summary(place, new Map())
		if (missing) throw new UserError("プロジェクトが見つかりません。", 404)
		if (place.running) throw new UserError("このプロジェクトはすでに Unity で開いています。", 409)
		if (!version) throw new UserError("プロジェクトの Unity のバージョンを読み取れません。", 409)
		const exe = (await this.editors.find()).get(version)
		if (!exe)
			throw new UserError(
				`Unity ${version} が見つかりません。Unity Hub でインストールしてから再度実行してください。`,
				404,
			)
		this.editors.launch(exe, ["-projectPath", place.path])
		return { version }
	}

	async closed(id: string): Promise<void> {
		if ((await this.state(id)) !== "closed")
			throw new UserError("プロジェクトが Unity で開かれています。終了してから再度実行してください。", 409)
	}
}

import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs"
import { cp, readdir, rm } from "node:fs/promises"
import { homedir } from "node:os"
import { isAbsolute, join, resolve } from "node:path"
import type { AppState, Pulse, RestoreResult, Settings } from "../../shared/types"
import { applyRestore, prepareRestore } from "../lib/backups"
import { Bundler } from "../lib/bundle"
import { nameConflicts, takeConflicts } from "../lib/conflicts"
import { cpuLoad } from "../lib/cpu"
import { Delivery } from "../lib/delivery"
import { UserError } from "../lib/errors"
import { Indexes } from "../lib/indexes"
import { Library } from "../lib/library"
import { fillLicenses } from "../lib/library/licenses"
import { isDrivePath, isInside } from "../lib/paths"
import { Projects } from "../lib/projects"
import { repositoryNames } from "../lib/repository-names"
import { Seller } from "../lib/seller"
import { Subscriptions } from "../lib/subscriptions"
import { now } from "../lib/time"
import { findEditors } from "../lib/unity-editors"
import { openPage, takeSilence } from "./contact"
import { logError } from "./http"
import { vault } from "./protect"
import { takeReveal } from "./reveal"
import { launch, notify, unityProjects } from "./windows"

export interface App {
	lib: Library
	indexes: Indexes
	subscriptions: Subscriptions
	delivery: Delivery
	seller: Seller
	projects: Projects
	bundler: Bundler
}

const DATA = ["blobs", "built", "thumbnails"]
const configDir = () => process.env.AVATANCE_DATA_DIR || join(process.env.LOCALAPPDATA || homedir(), "Avatance")
const alcomDir = () =>
	process.env.AVATANCE_ALCOM_DIR || join(process.env.LOCALAPPDATA || homedir(), "VRChatCreatorCompanion")
const configFile = () => join(configDir(), "config.json")

export function dataDir(): string {
	try {
		const { dataDir: dir } = JSON.parse(readFileSync(configFile(), "utf8"))
		if (typeof dir === "string" && isAbsolute(dir)) return dir
	} catch {}
	return configDir()
}

let app: App | null = null

export function useApp(): App {
	if (!app) {
		const dir = dataDir()
		if (dir !== configDir() && !existsSync(join(dir, "library.sqlite"))) {
			throw new UserError("素材の保存先が見つかりません。ドライブの接続を確認してください。", 503)
		}
		const lib = new Library(dir)
		lib.store.cleanTemp()
		lib.holdersOf = repositoryNames(alcomDir())
		const indexes = new Indexes(lib)
		const delivery = new Delivery(lib, indexes, openPage)
		app = {
			lib,
			indexes,
			subscriptions: new Subscriptions(lib, indexes),
			delivery,
			seller: new Seller(lib, vault),
			projects: new Projects(lib, alcomDir(), unityProjects, {
				find: () =>
					findEditors({
						programFiles: process.env.ProgramFiles ?? "C:\\Program Files",
						appData: process.env.APPDATA ?? "",
					}),
				launch,
			}),
			bundler: new Bundler(lib),
		}
	}
	return app
}

export function closeApp(): void {
	app?.projects.unwatch()
	app?.lib.close()
	app = null
}

function assertIdle({ delivery, projects }: App, action: string): void {
	if (delivery.waiting().some((w) => !w.error))
		throw new UserError(`VCC・ALCOM への受け渡しの完了後に${action}してください。`, 409)
	if (projects.busy) throw new UserError(`プロジェクトの照合の完了後に${action}してください。`, 409)
}

export function restoreLibrary(name: string): RestoreResult {
	const app = useApp()
	const { lib } = app
	assertIdle(app, "復元")
	const restoration = prepareRestore(lib.store, name)
	lib.backup("restore")
	closeApp()
	applyRestore(lib.store, restoration)
	return { missing: restoration.missing }
}

export async function moveData(target: string): Promise<void> {
	const app = useApp()
	const { lib } = app
	if (!isDrivePath(target)) throw new UserError("ドライブ名から始まる場所を入力してください。")
	const from = resolve(lib.dataDir)
	const to = resolve(target)
	if (isInside(from, to)) throw new UserError("今の保存先とは別の場所を選択してください。")
	assertIdle(app, "変更")
	const existed = existsSync(to)
	if (existed && (await readdir(to)).length) throw new UserError("空のフォルダを選択してください。")
	const changes = changeCount(lib)
	try {
		mkdirSync(to, { recursive: true })
		for (const name of DATA) await cp(join(from, name), join(to, name), { recursive: true })
		if (changeCount(lib) !== changes) throw new UserError("複製中に内容が変更されました。再度お試しください。", 409)
		lib.db.prepare("VACUUM INTO ?").run(join(to, "library.sqlite"))
		mkdirSync(configDir(), { recursive: true })
		writeFileSync(configFile(), JSON.stringify({ dataDir: to }))
	} catch (error) {
		for (const name of [...DATA, "library.sqlite"])
			await rm(join(to, name), { recursive: true, force: true }).catch(() => {})
		if (error instanceof UserError) throw error
		throw new UserError("新しい場所への複製に失敗しました。空き容量と書き込み権限を確認してください。")
	}
	closeApp()
}

export const readSettings = ({ lib, seller }: App): Settings => ({
	moveDownloads: lib.setting("moveDownloads") !== "0",
	blurAdult: lib.setting("blurAdult") !== "0",
	remindDays: Number(lib.setting("remindDays") ?? 30),
	seller: seller.profile.enabled(),
	checkUpdates: lib.setting("checkUpdates") !== "0",
	autoScan: lib.setting("autoScan") !== "0",
})

export const changeCount = (lib: Library): number => lib.one("SELECT total_changes() n")!.n

export function readState(app: App): AppState {
	const { lib, indexes, subscriptions, delivery } = app
	const stored = lib.memo("state", ["library", "indexes", "settings", "seller", "browsing"], () => {
		const extension = lib.access.extension()
		return {
			products: lib.products.list(),
			folders: lib.folders.list(),
			sets: lib.sets.list(),
			categories: lib.labels.list("categories"),
			tags: lib.labels.list("tags"),
			inbox: lib.files.inbox(),
			avatars: lib.avatars.list(),
			excluded: lib.booth.excluded(),
			indexes: indexes.list(),
			settings: readSettings(app),
			extension: extension && { pairedAt: extension.pairedAt },
		}
	})
	return {
		...stored,
		revisions: lib.revisions(),
		offers: subscriptions.list(),
		waiting: delivery.waiting(),
		conflicts: nameConflicts(lib),
	}
}

export const readPulse = ({ lib, delivery }: App): Pulse => ({
	revisions: lib.revisions(),
	waiting: delivery.waiting(),
	reveal: takeReveal(),
	silent: takeSilence(),
})

const IDLE_LOAD = 0.3
const STALE_SCAN = 6 * 3_600_000
let idleScanning = false

export async function idleScan(): Promise<void> {
	const app = useApp()
	if (idleScanning || app.projects.busy || !readSettings(app).autoScan) return
	idleScanning = true
	try {
		if ((await cpuLoad()) < IDLE_LOAD) await app.projects.startIdle(STALE_SCAN)
	} finally {
		idleScanning = false
	}
}

export function checkConflicts(): void {
	const found = takeConflicts(useApp().lib)
	if (!found.length) return
	const names = [...new Set(found.map((c) => c.name))]
	notify(
		"同名のパッケージがあります",
		`${names[0]}${names.length > 1 ? ` ほか${names.length - 1}件` : ""}と同名のパッケージが VCC・ALCOM のほかのリポジトリにあります。VCC・ALCOM での更新前に配布元を確認してください。`,
	)
}

export async function routine(): Promise<void> {
	const { lib, indexes } = useApp()
	lib.backup()
	void fillLicenses(lib).catch(logError)
	await indexes.refreshDaily()
	const updates = indexes.takeUpdates()
	if (updates.length) {
		const names = updates
			.slice(0, 3)
			.map((u) => `${u.name} ${u.version}`)
			.join("、")
		notify("新しいバージョンがあります", updates.length > 3 ? `${names} ほか${updates.length - 3}件` : names)
	}

	const { remindDays } = readSettings(useApp())
	const last = lib.setting("remindedAt")
	if (!remindDays || (last && Date.now() - Date.parse(last) < 7 * 86_400_000)) return
	const limit = new Date(Date.now() - remindDays * 86_400_000).toISOString()
	const stale = lib.products.countStale(limit)
	if (!stale) return
	lib.setSetting("remindedAt", now())
	notify("長期間未確認の商品があります", `${stale}件の商品を${remindDays}日以上確認していません。`)
}

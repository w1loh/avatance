import { existsSync } from "node:fs"
import { homedir } from "node:os"
import { join } from "node:path"
import type { AppState, PortraitOffer, Pulse, Settings } from "../../shared/types"
import { Bundler } from "../lib/bundle"
import { nameConflicts, takeConflicts } from "../lib/conflicts"
import { cpuLoad } from "../lib/cpu"
import { databaseFile } from "../lib/db"
import { Delivery } from "../lib/delivery"
import { UserError } from "../lib/errors"
import { Indexes } from "../lib/indexes"
import { Library } from "../lib/library"
import { fillLicenses } from "../lib/library/licenses"
import { Projects } from "../lib/projects"
import { NOTHING } from "../lib/projects/portraits"
import { repositoryNames } from "../lib/repository-names"
import { Seller } from "../lib/seller"
import { Subscriptions } from "../lib/subscriptions"
import { now } from "../lib/time"
import { findEditors } from "../lib/unity-editors"
import { openPage, takeSilence } from "./contact"
import { configDir, dataDir } from "./data-dir"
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

const alcomDir = () =>
	process.env.AVATANCE_ALCOM_DIR || join(process.env.LOCALAPPDATA || homedir(), "VRChatCreatorCompanion")

let app: App | null = null

export function useApp(): App {
	if (!app) {
		const dir = dataDir()
		if (dir !== configDir() && !existsSync(databaseFile(dir))) {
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

export const readSettings = ({ lib, seller }: App): Settings => ({
	moveDownloads: lib.setting("moveDownloads") !== "0",
	blurAdult: lib.setting("blurAdult") !== "0",
	remindDays: Number(lib.setting("remindDays") ?? 30),
	seller: seller.profile.enabled(),
	checkUpdates: lib.setting("checkUpdates") !== "0",
	autoScan: lib.setting("autoScan") !== "0",
	motions: lib.motions.layout(),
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
			motions: lib.motions.list(),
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

export async function nextPortrait(hurry: boolean): Promise<PortraitOffer> {
	const app = useApp()
	const { portraits } = app.projects
	const isIdle = async () =>
		readSettings(app).autoScan && (await portraits.hasUndrawn()) && (await cpuLoad()) < IDLE_LOAD
	return hurry || (await isIdle()) ? portraits.offer(hurry) : NOTHING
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

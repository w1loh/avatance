import { existsSync } from "node:fs"
import { readFile } from "node:fs/promises"
import { join, resolve } from "node:path"
import { LIBRARY_URL } from "@avatance/shared"
import { z } from "zod"
import { LINKS } from "../../shared/types"
import { listBackups } from "../lib/backups"
import { confirmConflict } from "../lib/conflicts"
import { UserError } from "../lib/errors"
import { Id } from "../lib/ids"
import { checkUpdate, releaseUrl } from "../lib/updates"
import type { Route } from "../utils/route"

export default (route: Route) => {
	route("get", "/state", () => readState(useApp()))
	route("get", "/pulse", () => readPulse(useApp()))
	route("get", "/usage", () => useApp().lib.store.usage())
	route("post", "/settings", async (event) => {
		const patch = z
			.object({
				moveDownloads: z.boolean(),
				blurAdult: z.boolean(),
				remindDays: z.int().min(0).max(3650),
				seller: z.boolean(),
				checkUpdates: z.boolean(),
				autoScan: z.boolean(),
			})
			.partial()
			.parse(await readJson(event))
		for (const [key, value] of Object.entries(patch))
			useApp().lib.setSetting(key === "seller" ? "sellerMode" : key, String(Number(value)))
	})
	route("post", "/folder", async (event) => {
		const { title, start } = z
			.object({ title: z.string().max(100), start: z.string().max(1000) })
			.parse(await readJson(event))
		return { path: await chooseFolder(title, start) }
	})
	route("get", "/data-dir", () => ({ path: dataDir() }))
	route("post", "/data-dir", async (event) =>
		moveData(z.object({ path: z.string().trim().min(1).max(1000) }).parse(await readJson(event)).path),
	)
	route("get", "/backups", () => listBackups(useApp().lib.dataDir))
	route("post", "/backups/restore", async (event) =>
		restoreLibrary(z.object({ name: z.string().max(100) }).parse(await readJson(event)).name),
	)
	route("post", "/pair", () => useApp().lib.access.startPairing())
	route("post", "/waiting/:key/dismiss", (event) => useApp().delivery.dismiss(getRouterParam(event, "key")!))
	route("get", "/licenses", async () =>
		JSON.parse(
			await readFile(process.env.AVATANCE_LICENSES ?? ".output/licenses.json", "utf8").catch(
				() => '{"components":[],"texts":[]}',
			),
		),
	)
	route("get", "/alcom", () => useApp().delivery.vpm.overview())
	route("post", "/alcom/shops", async (event) => {
		const { shop, enabled } = z
			.object({ shop: z.string().trim().min(1).max(200), enabled: z.boolean() })
			.parse(await readJson(event))
		useApp().delivery.vpm.repositories.set(shop, enabled)
	})
	route("post", "/alcom", async (event) => {
		const { lib, delivery } = useApp()
		const { id } = z.object({ id: Id.optional() }).parse(await readJson(event))
		if (id) delivery.vpm.repositories.opened(id)
		const url = `http://${getHeader(event, "host")}/vpm/${id ? `shops/${id}/` : ""}index.json`
		const header = `Authorization:Bearer ${lib.access.vpmToken()}`
		openUrl(`vcc://vpm/addRepo?url=${encodeURIComponent(url)}&headers[]=${encodeURIComponent(header)}`)
	})

	const extensionDir = () => resolve(process.env.AVATANCE_EXTENSION_DIR ?? "../extension/.output/chrome-mv3")
	route("get", "/extension-folder", () => ({ path: extensionDir() }))
	route("post", "/extension-folder", () => {
		const dir = extensionDir()
		if (!existsSync(join(dir, "manifest.json"))) throw new UserError("拡張のフォルダが見つかりません。", 404)
		openExternal(dir)
	})
	route("post", "/link", async (event) => {
		const { to } = z.object({ to: z.enum(Object.keys(LINKS) as [keyof typeof LINKS]) }).parse(await readJson(event))
		openExternal(LINKS[to])
	})
	route("post", "/pages/open", async (event) => {
		const { url } = z.object({ url: z.url({ protocol: /^https$/ }).max(2000) }).parse(await readJson(event))
		openPage(url)
	})
	route("post", "/library/open", () => openPage(LIBRARY_URL))
	route("get", "/update", (event) => checkUpdate(getQuery(event).force === "1"))
	route("post", "/update/open", () => openUrl(releaseUrl()))
	route("post", "/conflicts/confirm", async (event) => {
		const { vpmName, key } = z
			.object({ vpmName: z.string().max(214), key: z.string().max(4000) })
			.parse(await readJson(event))
		confirmConflict(useApp().lib, vpmName, key)
	})
}

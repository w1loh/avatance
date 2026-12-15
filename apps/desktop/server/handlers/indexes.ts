import { readFile, stat } from "node:fs/promises"
import { CARD_LIMIT, isAvatanceName, PackageId } from "@avatance/shared"
import type { H3Event } from "h3"
import { z } from "zod"
import { readCard } from "../lib/card"
import { UserError } from "../lib/errors"
import { Id } from "../lib/ids"
import { isDrivePath } from "../lib/paths"
import type { Route } from "../utils/route"

export default (route: Route) => {
	route("post", "/indexes/refresh", () => useApp().indexes.refreshAll())
	route("delete", "/indexes/:name", (event) => useApp().indexes.remove(offerId(event)))

	route("post", "/indexes/:name/fetch", async (event) => {
		useApp().delivery.fetch(
			offerId(event),
			z.object({ version: z.string().min(1).max(100) }).parse(await readJson(event)).version,
		)
	})

	const offerId = (event: H3Event) => PackageId.parse(getRouterParam(event, "name"))
	route("post", "/offers", async (event) => {
		const card = await readCard(
			z.string().min(1).max(1000).parse(getQuery(event).name),
			await readBytes(event, CARD_LIMIT),
		)
		return card === null ? null : useApp().subscriptions.receive(card)
	})
	route("post", "/offers/open", async (event) => {
		const { path } = z.object({ path: z.string().min(1).max(4096) }).parse(await readJson(event))
		const info = isAvatanceName(path) && isDrivePath(path) ? await stat(path).catch(() => null) : null
		if (!info?.isFile() || info.size > CARD_LIMIT) throw new UserError(".avatance ファイルを開けません。", 404)
		return useApp().subscriptions.receive(await readFile(path, "utf8"))
	})
	route("post", "/offers/:name/check", (event) => useApp().subscriptions.check(offerId(event)))
	route("post", "/offers/:name/accept", async (event) => ({
		productId: await useApp().subscriptions.accept(
			offerId(event),
			z.object({ sourceId: Id.nullable() }).parse(await readJson(event)).sourceId,
		),
	}))
	route("delete", "/offers/:name", (event) => useApp().subscriptions.decline(offerId(event)))
}

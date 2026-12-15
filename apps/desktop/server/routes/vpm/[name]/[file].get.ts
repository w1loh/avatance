import { createReadStream } from "node:fs"
import { stat } from "node:fs/promises"
import { UserError } from "../../../lib/errors"

const HOP = 50_000
const MAX_HOPS = 9

export default handle(async (event) => {
	const name = getRouterParam(event, "name")!
	const version = getRouterParam(event, "file", { decode: true })!.replace(/\.zip$/, "")
	const request = useApp().delivery.request(name, version)
	let timer: NodeJS.Timeout | undefined
	const path = await Promise.race([
		request,
		new Promise<null>((resolve) => {
			timer = setTimeout(resolve, HOP, null)
		}),
	]).finally(() => clearTimeout(timer))

	if (path === null) {
		request.catch(() => {})
		const hop = Number(getQuery(event).hop) || 0
		if (hop >= MAX_HOPS)
			throw new UserError("準備に時間がかかっています。Avatance で完了を確認後、再度お試しください。", 503)
		return sendRedirect(event, `${event.path.split("?")[0]}?hop=${hop + 1}`, 307)
	}
	setHeaders(event, { "content-type": "application/zip", "content-length": (await stat(path)).size })
	return sendStream(event, createReadStream(path))
})

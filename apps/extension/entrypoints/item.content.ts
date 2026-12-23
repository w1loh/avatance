import type { ItemState } from "@avatance/shared"
import { listenCards } from "../lib/card"
import { withApp } from "../lib/launch"
import { ask } from "../lib/messages"
import { parseDetails, parseFiles, parseItem } from "../lib/parse"
import { notify } from "../lib/ui"

function show(itemId: string, item: ItemState) {
	const open = () => void withApp(() => ask({ type: "open", itemId }))
	if (item.state === "saved") notify(`Avatance に保存済み・${item.label}`, "ok", open)
	else notify("Avatance の未整理にあります", "info", open)
}

function whenReady(ready: () => boolean, timeout: number): Promise<void> {
	if (ready()) return Promise.resolve()
	return new Promise((resolve) => {
		let scheduled = false
		const done = () => {
			observer.disconnect()
			clearTimeout(timer)
			resolve()
		}
		const observer = new MutationObserver(() => {
			if (scheduled) return
			scheduled = true
			requestAnimationFrame(() => {
				scheduled = false
				if (ready()) done()
			})
		})
		const timer = setTimeout(done, timeout)
		observer.observe(document.body, { childList: true, subtree: true })
	})
}

export default defineContentScript({
	matches: ["https://booth.pm/*/items/*", "https://booth.pm/items/*", "https://*.booth.pm/items/*"],
	excludeMatches: ["https://manage.booth.pm/*", "https://accounts.booth.pm/*"],
	async main() {
		listenCards()
		const first = parseItem(document, location.href)
		if (!first) return
		const { image, ...product } = first
		await whenReady(() => parseDetails(document).tags.length > 0, 10_000)
		const item = await ask({
			type: "item",
			data: product,
			image,
			details: parseDetails(document),
			files: parseFiles(document),
		}).catch(() => null)
		if (item) show(product.itemId, item)
	},
})

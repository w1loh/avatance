import { type ItemState, LIMITS } from "@avatance/shared"
import { ask } from "../lib/messages"
import { findThumbs, markThumb } from "../lib/thumb"

const DELAY = 500

export default defineContentScript({
	matches: ["https://booth.pm/*", "https://*.booth.pm/*"],
	excludeMatches: ["https://manage.booth.pm/*", "https://accounts.booth.pm/*"],
	main() {
		let scheduled = false
		async function scan() {
			scheduled = false
			const found = [...findThumbs(document)]
			for (let start = 0; start < found.length; start += LIMITS.products) {
				const chunk = found.slice(start, start + LIMITS.products)
				const items = await ask({ type: "items", itemIds: chunk.map(([itemId]) => itemId) }).catch(
					(): Record<string, ItemState> => ({}),
				)
				for (const [itemId, boxes] of chunk) {
					const item = items[itemId]
					if (item) for (const box of boxes) markThumb(box, item)
				}
			}
		}
		const schedule = () => {
			if (scheduled) return
			scheduled = true
			setTimeout(scan, DELAY)
		}
		void scan()
		new MutationObserver(schedule).observe(document.body, { childList: true, subtree: true })
	},
})

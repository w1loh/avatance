import { LIMITS } from "@avatance/shared"
import { greet } from "../lib/greet"
import { ask } from "../lib/messages"
import { findThumbs, markThumb } from "../lib/thumb"

const DELAY = 500
const RETRY = 30_000

type Thumbs = [string, HTMLElement[]][]

export default defineContentScript({
	matches: ["https://booth.pm/*", "https://*.booth.pm/*"],
	excludeMatches: ["https://manage.booth.pm/*", "https://accounts.booth.pm/*"],
	main() {
		let scheduled = false
		let waiting: Thumbs = []

		async function mark(thumbs: Thumbs) {
			for (let start = 0; start < thumbs.length; start += LIMITS.products) {
				const chunk = thumbs.slice(start, start + LIMITS.products)
				const items = await ask({ type: "items", itemIds: chunk.map(([itemId]) => itemId) }).catch(() => null)
				if (!items) {
					if (!waiting.length) setTimeout(retry, RETRY)
					waiting.push(...chunk)
					continue
				}
				for (const [itemId, summaries] of chunk) {
					const item = items[itemId]
					if (item) for (const summary of summaries) markThumb(summary, item)
				}
			}
		}
		function retry() {
			const thumbs = waiting.filter(([, summaries]) => summaries.some((s) => s.isConnected))
			waiting = []
			void mark(thumbs)
		}
		function scan() {
			scheduled = false
			void mark([...findThumbs(document)])
		}
		const schedule = () => {
			if (scheduled) return
			scheduled = true
			setTimeout(scan, DELAY)
		}
		void greet()
		scan()
		new MutationObserver(schedule).observe(document.body, { childList: true, subtree: true })
	},
})

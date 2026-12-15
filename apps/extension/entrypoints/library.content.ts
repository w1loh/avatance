import type { FileState } from "@avatance/shared"
import { ask } from "../lib/messages"
import { parseLibrary } from "../lib/parse"
import { label, notify, type Tone } from "../lib/ui"

const STATES: Record<FileState, [string, Tone]> = {
	owned: ["取得済み", "ok"],
	missing: ["未取得", "info"],
	new: ["前回なかったファイル", "warn"],
}

export default defineContentScript({
	matches: ["https://accounts.booth.pm/library*"],
	async main() {
		const page = parseLibrary(document)
		if (page.failed)
			notify(
				`${page.failed} 件のファイルの読み取りに失敗しました。BOOTH の画面が変更された可能性があります。`,
				"error",
			)
		if (!page.products.length) return
		try {
			const { files } = await ask({ type: "library", data: { products: page.products }, images: page.images })
			for (const [fileId, button] of page.buttons) {
				const state = files[fileId]
				if (state) button.before(label(...STATES[state]))
			}
		} catch (error) {
			notify((error as Error).message, "warn")
		}
	},
})

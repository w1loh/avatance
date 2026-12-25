import type { FileState } from "@avatance/shared"
import { listenCards } from "../lib/card"
import { chipFor } from "../lib/chip"
import { greet } from "../lib/greet"
import { ask } from "../lib/messages"
import { parseLibrary } from "../lib/parse"
import { offerTogether } from "../lib/together"
import { notify, type Tone } from "../lib/ui"

const STATES: Record<FileState, [string, Tone]> = {
	owned: ["取得済み", "ok"],
	missing: ["未取得", "info"],
	new: ["前回なかったファイル", "warn"],
}

export default defineContentScript({
	matches: ["https://accounts.booth.pm/library*", "https://accounts.booth.pm/orders/*"],
	async main() {
		listenCards()
		const page = parseLibrary(document)
		if (page.failed)
			notify(
				`${page.failed} 件のファイルの読み取りに失敗しました。BOOTH の画面が変更された可能性があります。`,
				"error",
			)
		if (!page.products.length) return void greet()
		offerTogether(page)
		const mark = async () => {
			const { files } = await ask({ type: "library", data: { products: page.products }, images: page.images })
			for (const [fileId, button] of page.buttons) {
				const state = files[fileId]
				if (state) chipFor(button).state(...STATES[state])
			}
		}
		await mark().catch(async (error: Error) => {
			if (!(await greet(true, () => void mark().catch(() => {})))) notify(error.message, "warn")
		})
	},
})

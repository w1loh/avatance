import { parseDownloadUrl, parseFileUrl } from "@avatance/shared"
import { answer } from "../lib/answer"
import { learn } from "../lib/cache"
import { reach } from "../lib/connection"
import { type CardBase, markDownload, push, startFile, tabFor, updateFile } from "../lib/deck"
import type { Message, Reply } from "../lib/messages"
import { flush, queue, RETRY } from "../lib/sender"
import { load } from "../lib/storage"

const POPUP_ONLY = new Set<Message["type"]>(["pair", "status"])
const TAB_ONLY = new Set<Message["type"]>(["group", "trim", "reveal", "launch", "open", "hello"])

const baseName = (path: string) => path.split(/[\\/]/).pop() ?? ""

async function cardFor(fileId: string, referrer: string): Promise<CardBase | null> {
	const product = (await load("files"))[fileId] ?? null
	const tabId = await tabFor(referrer, product?.itemId ?? null)
	if (tabId === null) return null
	const image = product ? ((await load("items"))[product.itemId]?.image ?? null) : null
	return { key: product?.itemId ?? `file:${fileId}`, tabId, product, image, group: null }
}

export default defineBackground(() => {
	void browser.storage.local.setAccessLevel({ accessLevel: "TRUSTED_CONTEXTS" })

	browser.alarms.onAlarm.addListener((alarm) => {
		if (alarm.name === RETRY) void flush()
	})
	browser.runtime.onStartup.addListener(() => void flush())

	browser.downloads.onCreated.addListener(async (item) => {
		const fileId = parseDownloadUrl(item.url)
		if (!fileId) return
		void reach("ping", {}).catch(() => {})
		const card = await startFile(fileId, await cardFor(fileId, item.referrer), item.id)
		const [now] = await browser.downloads.search({ id: item.id })
		if (now?.state === "interrupted") await markDownload(fileId, item.id, true)
		if (card?.group?.includes(fileId)) await push(card.tabId, { type: "started", fileId })
	})

	browser.downloads.onChanged.addListener(async (delta) => {
		const state = delta.state?.current
		if (!state) return
		const [item] = await browser.downloads.search({ id: delta.id })
		const fileId = item && parseDownloadUrl(item.url)
		if (!fileId) return
		if (state !== "complete") return markDownload(fileId, delta.id, state === "interrupted")
		const itemId = parseFileUrl(item.finalUrl ?? "", fileId)
		const known = (await load("files"))[fileId]
		const product = itemId && known?.itemId !== itemId ? await learn(itemId, [fileId]) : known
		await updateFile(fileId, { step: "sending", name: baseName(item.filename) })
		await queue.add({ fileId, path: item.filename, ...(product ? { product } : {}) })
		await flush()
	})

	browser.runtime.onMessage.addListener((message: Message, sender, respond: (reply: Reply<unknown>) => void) => {
		if (sender.id !== browser.runtime.id) return
		if (sender.tab ? POPUP_ONLY.has(message.type) : TAB_ONLY.has(message.type)) return
		answer(message, sender.tab?.id).then(
			(data) => respond({ ok: true, data }),
			(error) => respond({ ok: false, message: (error as Error).message }),
		)
		return true
	})
})

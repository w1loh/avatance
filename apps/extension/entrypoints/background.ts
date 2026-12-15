import {
	parseDownloadUrl,
	parseFileUrl,
	type DetailsResponse,
	type LibraryResponse,
	type PairResponse,
	type Wanted,
} from "@avatance/shared"
import { callApp, callPaired } from "../lib/app"
import { learn, remember, rememberItem } from "../lib/cache"
import type { Message, Reply, Status } from "../lib/messages"
import { TONES } from "../lib/palette"
import { Queue } from "../lib/queue"
import { load, save } from "../lib/storage"
import { supply } from "../lib/supply"

const RETRY = "retry"
const POPUP_ONLY = new Set<Message["type"]>(["pair", "status"])

export default defineBackground(() => {
	void browser.storage.local.setAccessLevel({ accessLevel: "TRUSTED_CONTEXTS" })

	const queue = new Queue({ get: () => load("pending"), set: (pending) => save({ pending }) }, async (item) => {
		const { wanted } = await callPaired<{ wanted?: Wanted[] }>("download", item)
		await supply(wanted, true)
	})

	async function flush() {
		const result = await queue.flush()
		await browser.action.setBadgeText({ text: result.left ? String(result.left) : result.errors.length ? "!" : "" })
		await browser.action.setBadgeBackgroundColor({ color: TONES.error.color })
		await save({ lastError: result.errors[0] ?? "" })
		if (!result.left) await browser.alarms.clear(RETRY)
		else if (!(await browser.alarms.get(RETRY))) await browser.alarms.create(RETRY, { periodInMinutes: 1 })
		return result
	}
	const flushPending = async () => {
		if ((await load("pending")).length) await flush()
	}

	browser.alarms.onAlarm.addListener((alarm) => {
		if (alarm.name === RETRY) void flush()
	})
	browser.runtime.onStartup.addListener(() => void flush())

	browser.downloads.onChanged.addListener(async (delta) => {
		if (delta.state?.current !== "complete") return
		const [item] = await browser.downloads.search({ id: delta.id })
		const fileId = item && parseDownloadUrl(item.url)
		if (!fileId) return
		const itemId = parseFileUrl(item.finalUrl ?? "", fileId)
		const known = (await load("files"))[fileId]
		const product = itemId && known?.itemId !== itemId ? await learn(itemId, [fileId]) : known
		await queue.add({ fileId, path: item.filename, ...(product ? { product } : {}) })
		await flush()
	})

	async function status(): Promise<Status> {
		const paired = !!(await load("token"))
		let message = ""
		let connected = false
		if (paired) {
			try {
				await callPaired("ping", {})
				connected = true
				await flush()
				message = await load("lastError")
			} catch (error) {
				message = (error as Error).message
			}
		}
		return { paired, connected, pending: (await load("pending")).length, message }
	}

	async function answer(message: Message): Promise<unknown> {
		switch (message.type) {
			case "library": {
				await remember(message.data.products, message.images)
				const result = await callPaired<LibraryResponse>("library", message.data)
				void supply(result.wanted)
				void flush()
				return result
			}
			case "item": {
				const { data, image, details, files } = message
				const response = (await load("token"))
					? await callPaired<DetailsResponse>("details", {
							itemId: data.itemId,
							shop: data.shop,
							details,
						}).catch(() => null)
					: null
				if (files.length || response?.item) await rememberItem(data, files, image, details)
				if (response) await supply(response.wanted.filter((w) => w.thumbnail))
				void flushPending()
				return response?.item ?? null
			}
			case "pair": {
				const { token } = await callApp<PairResponse>("pair", { code: message.code })
				await save({ token })
				return status()
			}
			case "status":
				return status()
		}
	}

	browser.runtime.onMessage.addListener((message: Message, sender, respond: (reply: Reply<unknown>) => void) => {
		if (sender.id !== browser.runtime.id || (sender.tab && POPUP_ONLY.has(message.type))) return
		answer(message).then(
			(data) => respond({ ok: true, data }),
			(error) => respond({ ok: false, message: (error as Error).message }),
		)
		return true
	})
})

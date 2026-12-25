import {
	parseDownloadUrl,
	parseFileUrl,
	type DetailsResponse,
	type DownloadResponse,
	type ItemsResponse,
	type LibraryResponse,
	type PairResponse,
} from "@avatance/shared"
import { callApp, callPaired, isUnreachable } from "../lib/app"
import { learn, remember, rememberItem } from "../lib/cache"
import { unsortedHashes, viewOf } from "../lib/cards"
import {
	type CardBase,
	closeCard,
	findCard,
	openCard,
	push,
	startFile,
	tabFor,
	trimGroup,
	updateFile,
} from "../lib/deck"
import type { Message, Reply, Status, Trouble } from "../lib/messages"
import { TONES } from "../lib/palette"
import { isFinal, Queue } from "../lib/queue"
import { load, save } from "../lib/storage"
import { supply } from "../lib/supply"

const RETRY = "retry"
const POPUP_ONLY = new Set<Message["type"]>(["pair", "status"])
const TAB_ONLY = new Set<Message["type"]>(["group", "trim", "reveal", "launch", "open", "hello"])
const GROUP_LIMIT = 20
const LAUNCH_WAIT = 60_000

const WARNED = "warned"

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

	const queue = new Queue({ get: () => load("pending"), set: (pending) => save({ pending }) }, async (item) => {
		try {
			const result = await callPaired<DownloadResponse>("download", item)
			await updateFile(item.fileId, {
				step: result.ignored ? "ignored" : (result.state ?? "saved"),
				...(result.file ? { hash: result.file.hash } : {}),
			})
			await supply(result.wanted, true)
		} catch (error) {
			await updateFile(
				item.fileId,
				isFinal(error) ? { step: "failed", error: (error as Error).message } : { step: "waiting" },
			)
			throw error
		}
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

	browser.downloads.onCreated.addListener(async (item) => {
		const fileId = parseDownloadUrl(item.url)
		if (!fileId) return
		void hello(false)
		const card = await startFile(fileId, await cardFor(fileId, item.referrer))
		const [now] = await browser.downloads.search({ id: item.id })
		if (now?.state === "interrupted") await updateFile(fileId, { step: "stopped" })
		if (card?.group?.includes(fileId)) await push(card.tabId, { type: "started", fileId })
	})

	browser.downloads.onChanged.addListener(async (delta) => {
		const state = delta.state?.current
		if (!state) return
		const [item] = await browser.downloads.search({ id: delta.id })
		const fileId = item && parseDownloadUrl(item.url)
		if (!fileId) return
		if (state !== "complete")
			return updateFile(fileId, { step: state === "interrupted" ? "stopped" : "downloading" })
		const itemId = parseFileUrl(item.finalUrl ?? "", fileId)
		const known = (await load("files"))[fileId]
		const product = itemId && known?.itemId !== itemId ? await learn(itemId, [fileId]) : known
		await updateFile(fileId, { step: "sending", name: baseName(item.filename) })
		await queue.add({ fileId, path: item.filename, ...(product ? { product } : {}) })
		await flush()
	})

	async function reach(path: string, body: unknown): Promise<boolean> {
		try {
			await callPaired(path, body)
			return true
		} catch (error) {
			if (isUnreachable(error)) return false
			throw error
		}
	}

	async function hello(always: boolean): Promise<Trouble | null> {
		if (!(await load("token"))) return null
		try {
			await callPaired("ping", {})
			await browser.storage.session.remove(WARNED)
			return null
		} catch (error) {
			const warned = (await browser.storage.session.get(WARNED))[WARNED]
			if (warned && !always) return null
			return { text: (error as Error).message, launch: isUnreachable(error) }
		}
	}

	async function waitForApp(): Promise<boolean> {
		const limit = Date.now() + LAUNCH_WAIT
		while (Date.now() < limit) {
			if (await reach("ping", {})) {
				await flush()
				return true
			}
			await new Promise((resolve) => setTimeout(resolve, 1000))
		}
		return false
	}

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

	async function answer(message: Message, tabId: number | undefined): Promise<unknown> {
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
			case "items":
				if (!(await load("token"))) return {}
				return (await callPaired<ItemsResponse>("items", { itemIds: message.itemIds })).items
			case "pair": {
				const { token } = await callApp<PairResponse>("pair", { code: message.code })
				await save({ token })
				return status()
			}
			case "status":
				return status()
			case "group": {
				if (tabId === undefined || !message.fileIds.length || message.fileIds.length > GROUP_LIMIT) return null
				await rememberItem(message.product, message.fileIds, message.image)
				const { itemId } = message.product
				await openCard({
					key: itemId,
					tabId,
					product: message.product,
					image: message.image,
					group: message.fileIds,
				})
				return null
			}
			case "trim":
				if (tabId !== undefined) await trimGroup(message.key, tabId, message.fileIds)
				return null
			case "reveal": {
				const card = await findCard((c) => c.key === message.key && c.tabId === tabId)
				if (!card) return true
				const hashes = unsortedHashes(card)
				if (hashes.length && !(await reach("reveal", { hashes, release: viewOf(card).action === "release" })))
					return false
				await closeCard(card.key)
				return true
			}
			case "hello": {
				const trouble = await hello(message.always)
				if (trouble) await browser.storage.session.set({ [WARNED]: true })
				return trouble
			}
			case "open":
				return await reach("reveal", { itemId: message.itemId })
			case "launch":
				return await waitForApp()
		}
	}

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

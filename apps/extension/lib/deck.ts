import { parseItemUrl } from "@avatance/shared"
import { type Card, type CardFile, pickTab, viewOf } from "./cards"
import type { Push } from "./messages"

const KEY = "cards"
const LIMIT = 30
const FRESH = 5 * 60_000

let writing: Promise<unknown> = Promise.resolve()

const read = async (): Promise<Card[]> => ((await browser.storage.session.get(KEY))[KEY] as Card[] | undefined) ?? []

function change<T>(run: (cards: Card[]) => T): Promise<T> {
	const result = writing.then(async () => {
		const cards = await read()
		const value = run(cards)
		await browser.storage.session.set({ [KEY]: cards.slice(-LIMIT) })
		return value
	})
	writing = result.catch(() => {})
	return result
}

export const push = (tabId: number, message: Push): Promise<void> =>
	browser.tabs.sendMessage(tabId, message).then(
		() => {},
		() => {},
	)

const show = (card: Card | undefined) => card && push(card.tabId, { type: "card", view: viewOf(card) })

export const findCard = async (match: (card: Card) => boolean): Promise<Card | undefined> => (await read()).find(match)

export type CardBase = Omit<Card, "files" | "at">

export async function tabFor(referrer: string, itemId: string | null): Promise<number | null> {
	const tabs = await browser.tabs.query({ url: ["https://booth.pm/*", "https://*.booth.pm/*"] })
	return pickTab(tabs, referrer, (url) => !!itemId && parseItemUrl(url.split(/[?#]/)[0]!) === itemId)
}

const has = (card: Card, fileId: string) => card.files.some((f) => f.fileId === fileId)

function replace(cards: Card[], card: Card): Card {
	const at = cards.findIndex((c) => c.key === card.key)
	if (at >= 0) cards.splice(at, 1)
	cards.push(card)
	return card
}

export async function openCard(card: CardBase): Promise<void> {
	await show(await change((cards) => replace(cards, { ...card, files: [], at: Date.now() })))
}

export async function startFile(fileId: string, base: CardBase | null, downloadId: number): Promise<Card | undefined> {
	const now = Date.now()
	const card = await change((cards) => {
		const again = cards.findLast((c) => now - c.at < FRESH && has(c, fileId))
		const file = again?.files.find((f) => f.fileId === fileId && f.step === "stopped")
		if (again && file) {
			Object.assign(file, { step: "downloading", downloadId })
			Object.assign(again, { at: now, tabId: base?.tabId ?? again.tabId })
			return again
		}
		const target =
			cards.find((c) => c.group?.includes(fileId) && !has(c, fileId)) ??
			(base
				? (cards.find(
						(c) => c.key === base.key && c.tabId === base.tabId && now - c.at < FRESH && !has(c, fileId),
					) ?? replace(cards, { ...base, files: [], at: now }))
				: undefined)
		if (!target) return
		target.files.push({ fileId, name: "", step: "downloading", downloadId })
		target.at = now
		return target
	})
	await show(card)
	return card
}

export async function markDownload(fileId: string, downloadId: number, stopped: boolean): Promise<void> {
	const card = await change((cards) => {
		const target = cards.findLast((c) => has(c, fileId))
		const file = target?.files.find((f) => f.fileId === fileId)
		if (file?.downloadId !== downloadId || !["downloading", "stopped"].includes(file.step)) return
		file.step = stopped ? "stopped" : "downloading"
		return target
	})
	await show(card)
}

export async function updateFile(fileId: string, update: Partial<CardFile>): Promise<void> {
	const card = await change((cards) => {
		const target = cards.findLast((c) => has(c, fileId))
		const file = target?.files.find((f) => f.fileId === fileId)
		if (!target || !file) return
		Object.assign(file, update)
		target.at = Date.now()
		return target
	})
	await show(card)
}

export async function trimGroup(key: string, tabId: number, fileIds: string[]): Promise<void> {
	const card = await change((cards) => {
		const at = cards.findIndex((c) => c.key === key && c.tabId === tabId && c.group)
		if (at < 0) return
		if (!fileIds.length) return void cards.splice(at, 1)
		const target = cards[at]!
		target.group = target.group!.filter((id) => fileIds.includes(id))
		target.files = target.files.filter((f) => fileIds.includes(f.fileId))
		return target
	})
	await show(card)
}

export const closeCard = (key: string): Promise<void> =>
	change((cards) => {
		const at = cards.findIndex((c) => c.key === key)
		if (at >= 0) cards.splice(at, 1)
	})

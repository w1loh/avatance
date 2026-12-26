import type { DetailsResponse, ItemsResponse, LibraryResponse, PairResponse } from "@avatance/shared"
import { callApp, callPaired } from "./app"
import { remember, rememberItem } from "./cache"
import { unsortedHashes, viewOf } from "./cards"
import { hello, reach, status, waitForApp } from "./connection"
import { closeCard, findCard, openCard, trimGroup } from "./deck"
import { GROUP_LIMIT, type Message } from "./messages"
import { flush, flushPending } from "./sender"
import { load, save } from "./storage"
import { supply } from "./supply"

type Of<T extends Message["type"]> = Extract<Message, { type: T }>

async function library({ data, images }: Of<"library">): Promise<LibraryResponse> {
	await remember(data.products, images)
	const result = await callPaired<LibraryResponse>("library", data)
	void supply(result.wanted)
	void flush()
	return result
}

async function item({ data, image, details, files }: Of<"item">): Promise<DetailsResponse["item"] | null> {
	const response = (await load("token"))
		? await callPaired<DetailsResponse>("details", { itemId: data.itemId, shop: data.shop, details }).catch(
				() => null,
			)
		: null
	if (files.length || response?.item) await rememberItem(data, files, image, details)
	if (response) await supply(response.wanted.filter((w) => w.thumbnail))
	void flushPending()
	return response?.item ?? null
}

async function items({ itemIds }: Of<"items">): Promise<ItemsResponse["items"]> {
	if (!(await load("token"))) return {}
	return (await callPaired<ItemsResponse>("items", { itemIds })).items
}

async function pair({ code }: Of<"pair">) {
	const { token } = await callApp<PairResponse>("pair", { code })
	await save({ token })
	return status()
}

async function group({ product, fileIds, image }: Of<"group">, tabId: number | undefined): Promise<null> {
	if (tabId === undefined || !fileIds.length || fileIds.length > GROUP_LIMIT) return null
	await rememberItem(product, fileIds, image)
	await openCard({ key: product.itemId, tabId, product, image, group: fileIds })
	return null
}

async function reveal({ key }: Of<"reveal">, tabId: number | undefined): Promise<boolean> {
	const card = await findCard((c) => c.key === key && c.tabId === tabId)
	if (!card) return true
	const hashes = unsortedHashes(card)
	if (hashes.length && !(await reach("reveal", { hashes, release: viewOf(card).action === "release" }))) return false
	await closeCard(card.key)
	return true
}

export async function answer(message: Message, tabId: number | undefined): Promise<unknown> {
	switch (message.type) {
		case "library":
			return library(message)
		case "item":
			return item(message)
		case "items":
			return items(message)
		case "pair":
			return pair(message)
		case "status":
			return status()
		case "group":
			return group(message, tabId)
		case "trim":
			if (tabId !== undefined) await trimGroup(message.key, tabId, message.fileIds)
			return null
		case "reveal":
			return reveal(message, tabId)
		case "hello":
			return hello(message.always)
		case "open":
			return reach("reveal", { itemId: message.itemId })
		case "launch":
			return waitForApp()
	}
}

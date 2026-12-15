import type { Wanted } from "@avatance/shared"
import { callPaired } from "./app"
import { learn } from "./cache"
import { fetchImage } from "./image"
import { load } from "./storage"

export async function supply(wanted: Wanted[] = [], downloaded = false): Promise<void> {
	let items = await load("items")
	for (const { itemId, thumbnail, details } of wanted) {
		if (downloaded && details && !items[itemId]?.details && (await learn(itemId, []))) items = await load("items")
		const seen = items[itemId]
		if (!seen) continue
		const image = thumbnail ? await fetchImage(seen.image) : undefined
		if (!image && !seen.details) continue
		await callPaired("details", {
			itemId,
			shop: seen.shop,
			...(image ? { thumbnail: image } : {}),
			...(seen.details ? { details: seen.details } : {}),
		}).catch(() => {})
	}
}

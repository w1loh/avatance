import { clip, isBoothImage, itemUrl, LIMITS, type BoothDetails, type BoothProduct } from "@avatance/shared"

export interface Item {
	product: BoothProduct
	image: string | null
	details: BoothDetails
}

const names = (list: unknown, max: number, count: number) =>
	Array.isArray(list) ? [...new Set(list.map((entry) => clip(entry?.name, max)).filter(Boolean))].slice(0, count) : []

export function readItem(itemId: string, data: any): Item | null {
	const name = clip(data?.name, LIMITS.name)
	if (String(data?.id) !== itemId || !name) return null
	const image = data.images?.[0]?.original
	return {
		product: { itemId, name, shop: clip(data.shop?.name, LIMITS.shop) },
		image: isBoothImage(image) ? image : null,
		details: {
			category: clip(data.category?.name, LIMITS.category),
			tags: names(data.tags, LIMITS.tag, LIMITS.tags),
			options: names(data.variations, LIMITS.option, LIMITS.options),
			adult: data.is_adult === true,
		},
	}
}

export async function fetchItem(itemId: string): Promise<Item | null> {
	try {
		const response = await fetch(`${itemUrl(itemId)}.json`, {
			credentials: "omit",
			signal: AbortSignal.timeout(15_000),
		})
		return response.ok ? readItem(itemId, await response.json()) : null
	} catch {
		return null
	}
}

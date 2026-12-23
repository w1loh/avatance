import {
	clip,
	isBoothImage,
	LIMITS,
	parseDownloadUrl,
	parseItemUrl,
	type BoothDetails,
	type BoothProduct,
	type LibraryRequest,
} from "@avatance/shared"

export interface LibraryPage {
	products: LibraryRequest["products"]
	buttons: Map<string, HTMLElement>
	cards: Map<string, Element>
	images: Record<string, string>
	failed: number
}

const text = (element: Element | null | undefined, max?: number) => clip(element?.textContent, max)

function closest<T>(start: Element, find: (element: Element) => T | null | undefined): T | null {
	for (let at = start.parentElement; at; at = at.parentElement) {
		const found = find(at)
		if (found) return found
	}
	return null
}

function readCard(card: Element): BoothProduct | null {
	const links = [...card.querySelectorAll<HTMLAnchorElement>('a[href*="/items/"]')]
	const itemId = links.map((a) => parseItemUrl(a.href)).find(Boolean)
	const name = links.map((a) => text(a.querySelector(".font-bold")) || text(a)).find(Boolean)
	if (!itemId || !name) return null
	const shopOf = (el: Element) =>
		[...el.querySelectorAll<HTMLAnchorElement>("a[href]")].find(
			(a) => /^https:\/\/[a-z0-9-]+\.booth\.pm\/?$/.test(a.href) && text(a),
		)
	const shop = shopOf(card) ?? closest(card, (el) => (el.matches(".l-order-detail-by-shop") ? shopOf(el) : null))
	return { itemId, name: name.slice(0, LIMITS.name), shop: text(shop, LIMITS.shop) }
}

export function parseLibrary(root: ParentNode): LibraryPage {
	const products = new Map<string, LibraryPage["products"][number]>()
	const buttons = new Map<string, HTMLElement>()
	const cards = new Map<string, Element>()
	const images: Record<string, string> = {}
	let failed = 0
	for (const button of root.querySelectorAll<HTMLElement>(".js-download-button[data-href]")) {
		const fileId = parseDownloadUrl(button.dataset.href ?? "")
		if (!fileId || buttons.has(fileId)) continue
		const name = closest(button, (el) =>
			el.matches(".legacy-list-item__center")
				? el.firstElementChild
				: [...el.querySelectorAll(".text-14")].find((e) => !e.closest(".js-download-button") && text(e)),
		)
		const card = closest(button, (el) => (el.querySelector('a[href*="/items/"]') ? el : null))
		const product = card && readCard(card)
		if (!name || !product) {
			failed++
			continue
		}
		buttons.set(fileId, button)
		if (!cards.has(product.itemId)) cards.set(product.itemId, card!)
		const image = [...card!.querySelectorAll<HTMLImageElement>('a[href*="/items/"] img')].find((img) =>
			isBoothImage(img.src),
		)
		if (image) images[product.itemId] = image.src
		const entry = products.get(product.itemId) ?? { ...product, files: [] }
		entry.files.push({ fileId, name: text(name, LIMITS.name) })
		products.set(product.itemId, entry)
	}
	return { products: [...products.values()], buttons, cards, images, failed }
}

export function parseItem(root: ParentNode, url: string): (BoothProduct & { image: string | null }) | null {
	const itemId = parseItemUrl(url.split(/[?#]/)[0]!)
	if (!itemId) return null
	for (const script of root.querySelectorAll('script[type="application/ld+json"]')) {
		try {
			const data = JSON.parse(script.textContent ?? "")
			if (data["@type"] !== "Product" || typeof data.name !== "string" || !data.name.trim()) continue
			const image = [data.image].flat().find(isBoothImage) ?? null
			return {
				itemId,
				name: clip(data.name, LIMITS.name),
				shop: clip(data.brand?.name, LIMITS.shop),
				image,
			}
		} catch {}
	}
	return null
}

export function parseDetails(root: ParentNode): BoothDetails {
	const tags = [...root.querySelectorAll<HTMLAnchorElement>('a[href*="tags"]')]
		.filter((link) => {
			const url = URL.parse(link.href)
			return url?.hostname === "booth.pm" && url.searchParams.get("tags[]") === text(link)
		})
		.map((link) => text(link))
	return {
		category: text(root.querySelector("#js-item-category-breadcrumbs a:last-of-type"), LIMITS.category),
		tags: [...new Set(tags)].filter((tag) => tag && tag.length <= LIMITS.tag).slice(0, LIMITS.tags),
		options: [...root.querySelectorAll(".variation-name")]
			.map((e) => text(e, LIMITS.option))
			.filter(Boolean)
			.slice(0, LIMITS.options),
	}
}

export function parseFiles(root: ParentNode): string[] {
	const links = [...root.querySelectorAll<HTMLElement>('[href*="/downloadables/"], [data-href*="/downloadables/"]')]
	return [
		...new Set(
			links
				.map((e) => parseDownloadUrl(e.getAttribute("href") ?? e.dataset.href ?? ""))
				.filter((id) => id !== null),
		),
	]
}

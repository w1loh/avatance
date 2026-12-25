import { type ItemState, parseItemUrl } from "@avatance/shared"
import { applyPalette, TONES, type Tone } from "./palette"
import { BRAND, CHIP, isolate, LOGO } from "./ui"

const STYLE = `
.tag { ${CHIP}; gap: 4px; min-height: 18px; padding: 0 8px 0 6px; font-size: 11px; line-height: 16px; }
.tag svg { width: 12px; height: 12px; }
`
const LABELS: Record<ItemState["state"], [string, Tone]> = { saved: ["保存済み", "ok"], unsorted: ["未整理", "info"] }
const DEPTH = 5
const MIN_WIDTH = 100
const SUMMARY_DEPTH = 3

const ITEM_LINK = 'a[href*="/items/"]'

const seen = new WeakSet<Element>()

const isOnly = (area: ParentNode, itemId: string) =>
	[...area.querySelectorAll<HTMLAnchorElement>(ITEM_LINK)].every((link) => {
		const other = parseItemUrl(link.href)
		return !other || other === itemId
	})

function boxOf(link: HTMLAnchorElement): HTMLElement | null {
	const image = link.querySelector("img")
	if (!image && getComputedStyle(link).backgroundImage === "none") return null
	let at = (image ?? link).parentElement
	for (let depth = 0; at && depth < DEPTH; depth++, at = at.parentElement)
		if (getComputedStyle(at).position !== "static") return at.offsetWidth >= MIN_WIDTH ? at : null
	return null
}

function summaryOf(box: HTMLElement): HTMLElement | null {
	let at: HTMLElement | null = box
	for (let depth = 0; at && depth < SUMMARY_DEPTH; depth++, at = at.parentElement) {
		const next = at.nextElementSibling
		if (next instanceof HTMLElement && getComputedStyle(next).position !== "absolute" && next.textContent?.trim())
			return next
	}
	return null
}

export function findThumbs(root: ParentNode): Map<string, HTMLElement[]> {
	const found = new Map<string, HTMLElement[]>()
	for (const link of root.querySelectorAll<HTMLAnchorElement>(ITEM_LINK)) {
		if (seen.has(link)) continue
		const itemId = parseItemUrl(link.href)
		if (!itemId) continue
		const box = boxOf(link)
		if (!box) continue
		seen.add(link)
		if (!isOnly(box, itemId)) continue
		if (seen.has(box)) continue
		seen.add(box)
		const summary = summaryOf(box)
		if (summary && isOnly(summary, itemId)) found.set(itemId, [...(found.get(itemId) ?? []), summary])
	}
	return found
}

export function markThumb(summary: HTMLElement, item: ItemState): void {
	const [text, tone] = LABELS[item.state]
	const { host, root } = isolate("span")
	root.innerHTML = `<style>${STYLE}</style><span class="tag" title="${BRAND}">${LOGO}<span></span></span>`
	const tag = root.querySelector<HTMLElement>(".tag")!
	tag.lastElementChild!.textContent = text
	Object.assign(tag.style, { background: TONES[tone].background, color: TONES[tone].color })
	applyPalette(host)
	const row = [...summary.children].find((child) => getComputedStyle(child).display === "flex")
	if (row) {
		Object.assign(host.style, { display: "flex", marginLeft: "auto", alignSelf: "center" })
		row.append(host)
	} else {
		Object.assign(host.style, { display: "flex", justifyContent: "flex-end" })
		summary.prepend(host)
	}
}

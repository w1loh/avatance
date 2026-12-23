import { closeView, waitStarted } from "./card"
import { chipFor } from "./chip"
import { ask } from "./messages"
import { applyPalette, FONT_FAMILY } from "./palette"
import type { LibraryPage } from "./parse"
import { BRAND, isolate, LOGO, MARK_SIZE } from "./ui"

export const TOGETHER_LIMIT = 20
const GAP = 3000
const TIMEOUT = 30_000

const FONT = `13px/1.6 ${FONT_FAMILY}`
const STYLE = `
:host { all: initial; }
.mark { display: inline-flex; }
.mark svg { width: ${MARK_SIZE}px; height: ${MARK_SIZE}px; }
.bar { display: flex; flex-wrap: wrap; align-items: center; gap: 10px; margin: 8px 0; font: ${FONT}; color: var(--info); }
.bar button { display: inline-flex; align-items: center; gap: 6px; min-height: 32px; padding: 4px 14px; border: 1px solid var(--accent); border-radius: 6px; background: var(--accent); color: var(--accent-text); font: inherit; font-weight: 700; cursor: pointer; }
.bar button:disabled { opacity: .45; cursor: default; }
:focus-visible { outline: 2px solid var(--accent); outline-offset: 2px; }
`

function mount(tag: string, html: string) {
	const { host, root } = isolate(tag)
	root.innerHTML = `<style>${STYLE}</style>${html}`
	applyPalette(host)
	return { host, root }
}

const press = (target: HTMLElement) => (target.querySelector("button") ?? target).click()

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms))

export function offerTogether(page: LibraryPage): void {
	for (const product of page.products) {
		const card = page.cards.get(product.itemId)
		if (!card || product.files.length < 2) continue
		const chosen: string[] = []
		const boxes: HTMLInputElement[] = []
		const bar = mount(
			"div",
			`<div class="bar"><button type="button" title="${BRAND}"><span class="mark">${LOGO}</span><span class="label"></span></button><span class="note"></span></div>`,
		)
		const button = bar.root.querySelector("button")!
		const caption = bar.root.querySelector<HTMLElement>(".label")!
		const note = bar.root.querySelector<HTMLElement>(".note")!
		const refresh = () => {
			caption.textContent = `選んだ ${chosen.length} 件をダウンロードして1つにまとめる`
			button.disabled = chosen.length < 2
			bar.host.style.display = chosen.length || note.textContent ? "block" : "none"
			for (const box of boxes) box.disabled = !box.checked && chosen.length >= TOGETHER_LIMIT
		}
		for (const { fileId, name } of product.files) {
			const target = page.buttons.get(fileId)
			if (!target) continue
			const box = chipFor(target).tick(`${name} をまとめて1リリースとして保存`)
			box.addEventListener("change", () => {
				if (box.checked) chosen.push(fileId)
				else chosen.splice(chosen.indexOf(fileId), 1)
				refresh()
			})
			boxes.push(box)
		}
		button.addEventListener("click", async () => {
			const fileIds = chosen.slice(0, TOGETHER_LIMIT)
			button.disabled = true
			for (const box of boxes) box.disabled = true
			try {
				await ask({
					type: "group",
					product: { itemId: product.itemId, name: product.name, shop: product.shop },
					image: page.images[product.itemId] ?? null,
					fileIds,
				})
				for (const [index, fileId] of fileIds.entries()) {
					note.textContent = `${index + 1} / ${fileIds.length} 件目をダウンロードしています`
					const started = waitStarted(fileId, TIMEOUT)
					press(page.buttons.get(fileId)!)
					if (!(await started)) {
						const done = fileIds.slice(0, index)
						if (!done.length) closeView(product.itemId)
						await ask({ type: "trim", key: product.itemId, fileIds: done })
						note.textContent = "ダウンロードが始まりませんでした。残りは個別にダウンロードしてください"
						return
					}
					if (index < fileIds.length - 1) await sleep(GAP)
				}
				note.textContent = `${fileIds.length} 件のダウンロードを始めました`
				chosen.length = 0
				for (const box of boxes) box.checked = false
			} catch (error) {
				note.textContent = (error as Error).message
			} finally {
				for (const box of boxes) box.disabled = false
				refresh()
			}
		})
		refresh()
		card.append(bar.host)
	}
}

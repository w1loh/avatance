import logo from "../../desktop/public/logo.svg?raw"
import { applyPalette, FONT_FAMILY, TONES, type Tone } from "./palette"

export type { Tone }

export const BRAND = "Avatance Connector"
export const LOGO = logo
	.replace(/fill="#[0-9a-f]+"/i, 'fill="currentColor"')
	.replace("<svg ", '<svg aria-hidden="true" ')

export const MARK_SIZE = 14
export const CHIP = `display: inline-flex; align-items: center; gap: 5px; box-sizing: border-box; min-height: 26px; padding: 2px 9px 2px 7px; border: 1px solid transparent; border-radius: 999px; font: 12px/1.6 ${FONT_FAMILY}; white-space: nowrap`

function mark(size: number): Element {
	const template = document.createElement("template")
	template.innerHTML = LOGO
	const svg = template.content.firstElementChild!
	svg.setAttribute("width", String(size))
	svg.setAttribute("height", String(size))
	return svg
}

export function isolate(tag: string): { host: HTMLElement; root: ShadowRoot } {
	const host = document.createElement(tag)
	host.style.all = "initial"
	return { host, root: host.attachShadow({ mode: "closed" }) }
}

const DIVIDER = "#e3e5e8"
const ROW = new Set(["flex", "inline-flex", "grid", "inline-grid"])

const sideways = (element: Element) => {
	const style = getComputedStyle(element)
	return ROW.has(style.display) && !style.flexDirection.startsWith("column")
}

export function below(button: HTMLElement, node: HTMLElement): void {
	Object.assign(node.style, { display: "flex", justifyContent: "flex-end", margin: "6px 0 12px" })
	let row: HTMLElement | null = button.parentElement
	for (let depth = 0; row && depth < 3 && !ROW.has(getComputedStyle(row).display); depth++) row = row.parentElement
	let line = row && ROW.has(getComputedStyle(row).display) ? row.parentElement : null
	for (let depth = 0; line?.parentElement && depth < 3 && sideways(line.parentElement); depth++)
		line = line.parentElement
	;(line ?? button).after(node)
	if (node.nextElementSibling)
		Object.assign(node.style, { paddingBottom: "12px", borderBottom: `1px solid ${DIVIDER}` })
}

let current: { host: HTMLElement; root: ShadowRoot; box: HTMLElement } | undefined

export function layer(): { root: ShadowRoot; box: HTMLElement } {
	if (current?.host.isConnected) return current
	const { host, root } = isolate("div")
	const box = document.createElement("div")
	Object.assign(box.style, {
		position: "fixed",
		right: "-8px",
		bottom: "-8px",
		zIndex: "2147483647",
		display: "grid",
		gap: "8px",
		justifyItems: "end",
		boxSizing: "border-box",
		maxHeight: "100vh",
		padding: "24px",
		overflowY: "auto",
		pointerEvents: "none",
	})
	const style = Object.assign(document.createElement("style"), {
		textContent:
			".layer > * { pointer-events: auto; } .layer > button:hover { filter: brightness(.96); } .layer > button:focus-visible { outline: 2px solid #2e2e2e; outline-offset: 2px; }",
	})
	box.className = "layer"
	root.append(style, box)
	document.body.append(host)
	current = { host, root, box }
	return current
}

export function notify(text: string, tone: Tone, open?: () => void, hint = "Avatance で開く"): HTMLElement {
	const element = document.createElement(open ? "button" : "div")
	element.title = open ? `${BRAND}・${hint}` : BRAND
	element.style.cssText = `display: inline-flex; box-sizing: border-box; max-width: 360px; min-height: 34px; margin: 0; padding: 0; overflow: hidden; border: 1px solid var(--border); border-radius: 17px; background: #fff; color: #1f1f1f; box-shadow: 0 4px 16px rgb(0 0 0 / .16); font: 13px/1.5 ${FONT_FAMILY}; text-align: left; cursor: ${open ? "pointer" : "default"};`
	if (open) element.addEventListener("click", open)
	else element.setAttribute("role", "status")
	applyPalette(element)
	const logo = document.createElement("span")
	logo.style.cssText = "display: inline-flex; align-items: center; padding: 0 7px 0 11px;"
	logo.append(mark(MARK_SIZE + 2))
	const state = document.createElement("span")
	const { background, color } = TONES[tone]
	state.style.cssText = `display: inline-flex; align-items: center; padding: 6px 14px; background: ${background}; color: ${color};`
	state.textContent = open ? `${text} ›` : text
	element.append(logo, state)
	layer().box.append(element)
	return element
}

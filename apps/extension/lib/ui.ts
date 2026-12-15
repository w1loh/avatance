import { TONES, type Tone } from "./palette"

export type { Tone }

function isolate(tag: string): { host: HTMLElement; root: ShadowRoot } {
	const host = document.createElement(tag)
	host.style.all = "initial"
	return { host, root: host.attachShadow({ mode: "closed" }) }
}

function badge(text: string, tone: Tone): HTMLElement {
	const element = document.createElement("span")
	element.textContent = text
	const { background, color } = TONES[tone]
	Object.assign(element.style, {
		display: "inline-block",
		padding: "2px 8px",
		margin: "4px 0",
		borderRadius: "4px",
		font: '12px/1.6 "Yu Gothic UI", "Meiryo", system-ui, sans-serif',
		background,
		color,
	})
	return element
}

export function label(text: string, tone: Tone): HTMLElement {
	const { host, root } = isolate("span")
	root.append(badge(text, tone))
	return host
}

let box: HTMLElement | undefined
let boxHost: HTMLElement | undefined

function container(): HTMLElement {
	if (box && boxHost?.isConnected) return box
	const { host, root } = isolate("div")
	box = document.createElement("div")
	Object.assign(box.style, {
		position: "fixed",
		right: "16px",
		bottom: "16px",
		zIndex: "2147483647",
		display: "grid",
		gap: "6px",
		justifyItems: "end",
		maxWidth: "320px",
	})
	root.append(box)
	document.body.append(host)
	boxHost = host
	return box
}

export function notify(text: string, tone: Tone): HTMLElement {
	const element = badge(text, tone)
	container().append(element)
	return element
}

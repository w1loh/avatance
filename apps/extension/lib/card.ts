import { LAUNCH_URL } from "./app"
import type { CardTone, CardView } from "./cards"
import { withApp } from "./launch"
import { ask, type Push } from "./messages"
import { applyPalette, FONT_FAMILY } from "./palette"
import { BRAND, layer, LOGO } from "./ui"

const ICONS: Record<CardTone, string> = {
	busy: '<path d="M10 2a8 8 0 1 1-8 8"/>',
	done: '<circle cx="10" cy="10" r="8"/><path d="m6.5 10.2 2.4 2.4 4.6-5"/>',
	wait: '<circle cx="10" cy="10" r="8"/><path d="M10 5.5V10l3 2"/>',
	error: '<circle cx="10" cy="10" r="8"/><path d="M10 6v4.5M10 14v.01"/>',
}
const ACTIONS = { reveal: "Avatance で整理", release: "1つのリリースとして整理", launch: "Avatance を起動" }

const STYLE = `
.card { --surface: light-dark(#fcfcfb, #212121); --text: light-dark(#1f1f1f, #ededed); --muted: light-dark(#5c5c5c, #a6a6a6); --block: light-dark(#e4e4e1, #2e2e2e);
	color-scheme: light dark; width: min(400px, calc(100vw - 32px)); overflow: hidden; border: 1px solid var(--border); border-radius: 10px;
	background: var(--surface); color: var(--text); box-shadow: 0 8px 28px rgb(0 0 0 / .18); text-align: left;
	font: 14px/1.6 ${FONT_FAMILY}; animation: enter .24s cubic-bezier(.2, .8, .2, 1); }
.card.leaving { opacity: 0; transform: translateX(16px); transition: .18s; }
@keyframes enter { from { opacity: 0; transform: translateY(16px); } }
.brand { display: flex; align-items: center; gap: 8px; padding: 4px 6px 4px 14px; border-bottom: 1px solid var(--border); line-height: 1.4; }
.brand strong { font-size: 13px; }
.logo svg { display: block; width: 20px; height: 20px; }
.logo path { fill: currentColor; }
button { font: inherit; color: inherit; cursor: pointer; }
button:focus-visible { outline: 2px solid var(--accent); outline-offset: 2px; }
.close { margin-left: auto; width: 32px; height: 32px; padding: 8px; border: 0; border-radius: 6px; background: none; color: var(--muted); }
.close:hover { background: var(--block); }
.close svg { display: block; width: 16px; height: 16px; }
.head { display: grid; grid-template-columns: 20px minmax(0, 1fr); gap: 10px; padding: 12px 14px 10px; }
.head p, .item p { margin: 0; }
.mark svg { display: block; width: 20px; height: 20px; margin-top: 3px; }
[data-tone="done"] .mark { color: var(--ok); }
[data-tone="busy"] .mark, [data-tone="wait"] .mark { color: var(--muted); }
[data-tone="error"] .mark { color: var(--error); }
[data-tone="busy"] .mark svg { animation: spin .9s linear infinite; }
@keyframes spin { to { transform: rotate(1turn); } }
.title { font-weight: 700; line-height: 1.45; padding-top: 2px; }
.detail { color: var(--muted); font-size: 12px; margin-top: 2px !important; }
.item { display: grid; grid-template-columns: 64px minmax(0, 1fr); gap: 12px; padding: 0 14px 12px; }
.thumb { width: 64px; height: 64px; border-radius: 6px; object-fit: cover; background: var(--block); }
.name { font-weight: 700; line-height: 1.45; display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden; }
.shop, .files li { color: var(--muted); font-size: 12px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.files { margin: 4px 0 0; padding: 0; list-style: none; }
.actions { display: flex; justify-content: flex-end; gap: 8px; padding: 0 14px 14px; }
.actions button { min-height: 34px; padding: 4px 14px; border-radius: 6px; border: 1px solid var(--border); background: none; }
.actions .main { border-color: var(--accent); background: var(--accent); color: var(--accent-text); font-weight: 700; }
.timer { height: 2px; background: var(--muted); transform-origin: left; }
[hidden] { display: none !important; }
@media (prefers-reduced-motion: reduce) { .card { animation: none; } .card.leaving { transition: none; } [data-tone="busy"] .mark svg { animation-duration: 3s; } }
`

const svg = (inner: string, view = "0 0 20 20") =>
	`<svg viewBox="${view}" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${inner}</svg>`

const TEMPLATE = `<header class="brand"><span class="logo">${LOGO}</span><strong>${BRAND}</strong>
<button class="close" aria-label="閉じる">${svg('<path d="m3 3 10 10M13 3 3 13"/>', "0 0 16 16")}</button></header>
<div class="head" role="status"><span class="mark"></span><div><p class="title"></p><p class="detail"></p></div></div>
<div class="item"><img class="thumb" alt="" hidden><div><p class="name"></p><p class="shop"></p><ul class="files"></ul></div></div>
<div class="actions"><button type="button" class="sub">閉じる</button><button type="button" class="main"></button></div>
<div class="timer" hidden></div>`

const cards = new Map<string, { element: HTMLElement; view: CardView; countdown?: Animation }>()

export function closeView(key: string): void {
	const entry = cards.get(key)
	if (!entry) return
	cards.delete(key)
	entry.countdown?.cancel()
	entry.element.classList.add("leaving")
	setTimeout(() => entry.element.remove(), 180)
}

function create(key: string): HTMLElement {
	const { box, root } = layer()
	if (!root.querySelector("style[data-card]")) {
		const style = Object.assign(document.createElement("style"), { textContent: STYLE })
		style.dataset.card = ""
		root.prepend(style)
	}
	const element = document.createElement("section")
	element.className = "card"
	element.setAttribute("aria-label", BRAND)
	applyPalette(element)
	element.innerHTML = TEMPLATE
	const at = (selector: string) => element.querySelector<HTMLElement>(selector)!
	at(".close").addEventListener("click", () => closeView(key))
	at(".sub").addEventListener("click", () => closeView(key))
	at(".main").addEventListener("click", async () => {
		const main = at(".main") as HTMLButtonElement
		if (cards.get(key)?.view.action === "launch") {
			main.disabled = true
			main.textContent = "起動しています"
			location.href = LAUNCH_URL
			if (!(await ask({ type: "launch" }).catch(() => false)) && cards.get(key)?.view.action === "launch") {
				main.disabled = false
				main.textContent = ACTIONS.launch
			}
			return
		}
		closeView(key)
		await withApp(() => ask({ type: "reveal", key }))
	})
	const pause = () => cards.get(key)?.countdown?.pause()
	const resume = () => {
		const countdown = cards.get(key)?.countdown
		if (countdown?.playState === "paused" && !element.matches(":hover, :focus-within")) countdown.play()
	}
	element.addEventListener("pointerenter", pause)
	element.addEventListener("focusin", pause)
	element.addEventListener("pointerleave", resume)
	element.addEventListener("focusout", () => setTimeout(resume))
	box.append(element)
	return element
}

function render(view: CardView) {
	const known = cards.get(view.key)
	const element = known?.element ?? create(view.key)
	const at = (selector: string) => element.querySelector<HTMLElement>(selector)!
	element.dataset.tone = view.tone
	at(".mark").innerHTML = svg(ICONS[view.tone])
	at(".title").textContent = view.title
	at(".detail").textContent = view.detail
	at(".detail").hidden = !view.detail
	at(".name").textContent = view.name
	at(".shop").textContent = view.shop
	const image = at(".thumb") as HTMLImageElement
	image.hidden = !view.image
	if (view.image && image.src !== view.image) image.src = view.image
	at(".files").replaceChildren(
		...view.files.map((name) => Object.assign(document.createElement("li"), { textContent: name })),
	)
	const main = at(".main") as HTMLButtonElement
	if (known?.view.action !== view.action) {
		main.disabled = false
		main.textContent = view.action ? ACTIONS[view.action] : ""
	}
	at(".actions").hidden = !view.action
	known?.countdown?.cancel()
	at(".timer").hidden = !view.life
	const countdown = view.life
		? at(".timer").animate([{ transform: "scaleX(1)" }, { transform: "scaleX(0)" }], {
				duration: view.life,
				fill: "forwards",
			})
		: undefined
	if (countdown) {
		countdown.onfinish = () => closeView(view.key)
		if (element.matches(":hover, :focus-within")) countdown.pause()
	}
	cards.set(view.key, { element, view, ...(countdown ? { countdown } : {}) })
}

const started = new Map<string, () => void>()

export function waitStarted(fileId: string, timeout: number): Promise<boolean> {
	return new Promise((resolve) => {
		const timer = setTimeout(() => {
			started.delete(fileId)
			resolve(false)
		}, timeout)
		started.set(fileId, () => {
			clearTimeout(timer)
			started.delete(fileId)
			resolve(true)
		})
	})
}

export function listenCards(): void {
	browser.runtime.onMessage.addListener((message: Push, sender) => {
		if (sender.id !== browser.runtime.id) return
		if (message.type === "card") render(message.view)
		else if (message.type === "started") started.get(message.fileId)?.()
	})
}

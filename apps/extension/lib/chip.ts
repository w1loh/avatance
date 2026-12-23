import { applyPalette, TONES, type Tone } from "./palette"
import { BRAND, below, CHIP, isolate, LOGO, MARK_SIZE } from "./ui"

const STYLE = `
.chip { ${CHIP}; gap: 0; padding: 0; overflow: hidden; border-color: var(--border); background: #fff; color: #1f1f1f; }
.chip:has(input:checked) { border-color: var(--accent); }
.mark { display: inline-flex; padding: 0 5px 0 8px; }
.mark svg { width: ${MARK_SIZE}px; height: ${MARK_SIZE}px; }
.tick { display: inline-flex; align-items: center; gap: 5px; padding-right: 10px; cursor: pointer; }
.tick input { width: 14px; height: 14px; margin: 0; accent-color: var(--accent); cursor: pointer; }
.state { align-self: stretch; display: inline-flex; align-items: center; justify-content: center; min-width: 10em; padding: 0 10px; }
.tick:empty, .state:empty { display: none; }
:focus-visible { outline: 2px solid var(--accent); outline-offset: 2px; }
`

export interface FileChip {
	state(text: string, tone: Tone): void
	tick(label: string): HTMLInputElement
}

const chips = new WeakMap<HTMLElement, FileChip>()

export function chipFor(button: HTMLElement): FileChip {
	const known = chips.get(button)
	if (known) return known
	const { host, root } = isolate("span")
	root.innerHTML = `<style>${STYLE}</style><span class="chip" title="${BRAND}"><span class="mark">${LOGO}</span><label class="tick"></label><span class="state"></span></span>`
	applyPalette(host)
	below(button, host)
	const tick = root.querySelector<HTMLElement>(".tick")!
	const state = root.querySelector<HTMLElement>(".state")!
	const chip: FileChip = {
		state(text, tone) {
			const { background, color } = TONES[tone]
			state.textContent = text
			Object.assign(state.style, { background, color })
		},
		tick(label) {
			tick.innerHTML = '<input type="checkbox"><span>まとめて1リリースとして保存</span>'
			const box = tick.querySelector("input")!
			box.setAttribute("aria-label", label)
			return box
		},
	}
	chips.set(button, chip)
	return chip
}

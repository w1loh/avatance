const MIN = 40
const GROW = 240
const observers = new WeakMap<HTMLTableElement, ResizeObserver>()
const storageKey = (key: string) => `avatance:columns:${key}`

function load(key: string): Record<number, number> {
	try {
		return JSON.parse(localStorage.getItem(storageKey(key)) ?? "{}") ?? {}
	} catch {
		return {}
	}
}

function setup(table: HTMLTableElement, key: string) {
	const cells = [...(table.tHead?.rows[0]?.cells ?? [])] as HTMLTableCellElement[]
	if (!cells.length || table.classList.contains("sized")) return
	const grow = cells.findIndex((th) => "grow" in th.dataset)
	const fixed = cells.map((th) => "fixed" in th.dataset || !th.textContent?.trim())
	const defaults = cells.map((th) =>
		th.dataset.width ? Number(th.dataset.width) : Math.ceil(th.getBoundingClientRect().width),
	)
	const saved = load(key)
	const prefs = defaults.map((width, i) => (fixed[i] ? width : (saved[i] ?? width)))
	const measure = () => table.parentElement?.clientWidth ?? table.clientWidth
	const layout = (room = measure()) => {
		const sum = (pick: (i: number) => boolean) => prefs.reduce((n, w, i) => n + (i !== grow && pick(i) ? w : 0), 0)
		const loose = sum((i) => !fixed[i])
		const spare = room - sum((i) => !!fixed[i]) - (grow >= 0 ? GROW : 0)
		const factor = loose > 0 && spare < loose ? Math.max(0, spare) / loose : 1
		cells.forEach((th, i) => {
			th.style.width =
				i === grow ? "" : `${Math.round(fixed[i] ? prefs[i]! : Math.max(MIN, prefs[i]! * factor))}px`
		})
		return factor
	}
	table.classList.add("sized")
	layout()
	const observer = new ResizeObserver(() => layout())
	observer.observe(table.parentElement ?? table)
	observers.set(table, observer)
	const save = () => {
		const widths: Record<number, number> = {}
		prefs.forEach((width, i) => {
			if (!fixed[i] && i !== grow && width !== defaults[i]) widths[i] = width
		})
		localStorage.setItem(storageKey(key), JSON.stringify(widths))
	}
	cells.forEach((th, i) => {
		if (fixed[i]) return
		const next = cells.findIndex((_, j) => j > i && !fixed[j])
		const right = grow >= 0 && i >= grow
		const target = right ? next : i
		if (target < 0) return
		const sign = right ? -1 : 1
		const handle = document.createElement("span")
		handle.className = "col-resize"
		handle.setAttribute("aria-hidden", "true")
		handle.addEventListener("click", (event) => event.stopPropagation())
		handle.addEventListener("dblclick", (event) => {
			event.stopPropagation()
			prefs[target] = defaults[target]!
			layout()
			save()
		})
		handle.addEventListener("pointerdown", (event) => {
			event.preventDefault()
			event.stopPropagation()
			handle.setPointerCapture(event.pointerId)
			const start = event.clientX
			const width = cells[target]!.getBoundingClientRect().width
			const room = measure()
			const factor = layout(room) || 1
			table.classList.add("resizing")
			let x = start
			let frame = 0
			const apply = () => {
				frame = 0
				prefs[target] = Math.max(MIN, Math.round((width + sign * (x - start)) / factor))
				layout(room)
			}
			const move = (e: PointerEvent) => {
				x = e.clientX
				frame ||= requestAnimationFrame(apply)
			}
			const up = () => {
				if (frame) {
					cancelAnimationFrame(frame)
					apply()
				}
				handle.removeEventListener("pointermove", move)
				handle.removeEventListener("pointerup", up)
				handle.removeEventListener("pointercancel", up)
				table.classList.remove("resizing")
				save()
			}
			handle.addEventListener("pointermove", move)
			handle.addEventListener("pointerup", up)
			handle.addEventListener("pointercancel", up)
		})
		th.append(handle)
	})
	table.addEventListener("mouseover", (event) => {
		const target = event.target as HTMLElement
		if (target.closest("button:not(.row-name), [role=checkbox], .col-resize")) return
		for (let el: HTMLElement | null = target; el && el !== table; el = el.parentElement) {
			if (el.scrollWidth > el.clientWidth + 1) {
				el.title = el.textContent?.trim() ?? ""
				return
			}
			if (el.tagName === "TD" || el.tagName === "TH") return
		}
	})
}

export default defineNuxtPlugin((nuxtApp) => {
	nuxtApp.vueApp.directive<HTMLTableElement, string>("columns", {
		mounted(table, { value }) {
			setup(table, value)
		},
		updated(table, { value }) {
			setup(table, value)
		},
		unmounted(table) {
			observers.get(table)?.disconnect()
		},
	})
})

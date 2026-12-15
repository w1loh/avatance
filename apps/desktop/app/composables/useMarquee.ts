const FIXED = ".page > :not(.cards, .list, .empty), .banner, thead, input, a, label, .actions"
const EDGE = 40

export function dragProducts(event: DragEvent, id: string, marked: string[]) {
	writeDraggedIds(event, marked.includes(id) ? marked : [id])
}

export function useMarquee(marked: Ref<string[]>, opened?: Ref<string | null>) {
	const box = shallowRef<{ left: string; top: string; width: string; height: string } | null>(null)
	const active = ref(false)
	let main: HTMLElement | null = null
	let end: ((restore: boolean) => void) | null = null
	let anchor: string | null = null
	let kept: string[] = []

	function keep(id: string | null) {
		anchor = id
		kept = marked.value
	}
	function pick(event: MouseEvent) {
		const target = event.target as HTMLElement
		const id = target.closest<HTMLElement>("[data-mark]")?.dataset.mark
		if (!id || target.closest(".actions")) return
		if (!event.ctrlKey && !event.shiftKey) {
			setTimeout(() => keep(id))
			return
		}
		event.preventDefault()
		event.stopPropagation()
		setTimeout(() => {
			const ids = [...main!.querySelectorAll<HTMLElement>("[data-mark]")].map((item) => item.dataset.mark!)
			const from = event.shiftKey ? ids.indexOf(anchor ?? id) : -1
			if (from < 0) {
				const old = marked.value.length || !opened?.value ? marked.value : [opened.value]
				marked.value = old.includes(id) ? old.filter((m) => m !== id) : [...old, id]
				return keep(id)
			}
			const to = ids.indexOf(id)
			anchor ??= id
			kept = kept.filter((m) => marked.value.includes(m))
			marked.value = [...new Set([...kept, ...ids.slice(Math.min(from, to), Math.max(from, to) + 1)])]
		})
	}

	function start(event: PointerEvent) {
		const target = event.target as HTMLElement
		const button = target.closest("button")
		const add = event.ctrlKey || event.shiftKey
		if (end || event.button || event.pointerType === "touch" || target.closest(FIXED)) return
		if (
			!add &&
			(target.closest("[draggable=true] .item") ||
				(button && (button !== target || !button.parentElement!.dataset.mark)))
		)
			return
		const area = main!
		const view = area.getBoundingClientRect()
		if (event.clientX >= view.left + area.clientWidth) return

		const base = marked.value
		const from = { x: event.clientX, y: event.clientY + area.scrollTop }
		let { clientX: x, clientY: y } = event
		let items: { id: string; left: number; right: number; top: number; bottom: number }[] = []
		let frame = 0
		const head = [...area.querySelectorAll<HTMLElement>(".page-bar")].reduce(
			(sum, bar) => sum + bar.offsetHeight,
			0,
		)

		function draw() {
			const pull =
				y < view.top + head + EDGE
					? y - view.top - head - EDGE
					: y > view.bottom - EDGE
						? y - view.bottom + EDGE
						: 0
			if (pull) area.scrollTop += Math.max(-24, Math.min(24, pull / 3))
			const offset = area.scrollTop
			const left = Math.max(view.left, Math.min(from.x, x))
			const right = Math.min(view.left + area.clientWidth, Math.max(from.x, x))
			const top = Math.min(from.y, y + offset)
			const bottom = Math.max(from.y, y + offset)
			const hits = items
				.filter((i) => i.left < right && i.right > left && i.top < bottom && i.bottom > top)
				.map((i) => i.id)
			const next = add ? [...new Set([...base, ...hits])] : hits
			if (next.length !== marked.value.length || next.some((id, at) => id !== marked.value[at]))
				marked.value = next
			const upper = Math.max(view.top, top - offset)
			box.value = {
				left: `${left}px`,
				top: `${upper}px`,
				width: `${right - left}px`,
				height: `${Math.max(0, Math.min(view.bottom, bottom - offset) - upper)}px`,
			}
			frame = requestAnimationFrame(draw)
		}
		function move(event: PointerEvent) {
			;({ clientX: x, clientY: y } = event)
			if (frame || Math.hypot(x - from.x, y + area.scrollTop - from.y) < 5) return
			area.setPointerCapture(event.pointerId)
			items = [...area.querySelectorAll<HTMLElement>("[data-mark]")].map((item) => {
				const { left, right, top, bottom } = item.getBoundingClientRect()
				return {
					id: item.dataset.mark!,
					left,
					right,
					top: top + area.scrollTop,
					bottom: bottom + area.scrollTop,
				}
			})
			active.value = true
			draw()
		}
		const block = (event: Event) => {
			event.preventDefault()
			event.stopPropagation()
		}
		const key = (event: KeyboardEvent) => {
			if (event.key === "Escape") end?.(true)
		}
		const up = () => {
			if (frame) {
				window.addEventListener("click", block, { capture: true, once: true })
				setTimeout(() => window.removeEventListener("click", block, true))
				keep(marked.value.find((id) => !base.includes(id)) ?? marked.value[0] ?? null)
			} else if (!add && !target.closest("[data-mark]") && marked.value.length) {
				marked.value = []
				keep(null)
			}
			end?.(false)
		}
		const cancel = () => end?.(true)
		end = (restore) => {
			cancelAnimationFrame(frame)
			if (restore && frame) marked.value = base
			box.value = null
			active.value = false
			end = null
			area.removeEventListener("dragstart", block, true)
			area.removeEventListener("selectstart", block, true)
			window.removeEventListener("pointermove", move)
			window.removeEventListener("pointerup", up)
			window.removeEventListener("pointercancel", cancel)
			window.removeEventListener("keydown", key)
		}
		area.addEventListener("dragstart", block, true)
		area.addEventListener("selectstart", block, true)
		window.addEventListener("pointermove", move)
		window.addEventListener("pointerup", up)
		window.addEventListener("pointercancel", cancel)
		window.addEventListener("keydown", key)
	}

	onMounted(() => {
		main = document.querySelector("main")
		main!.addEventListener("pointerdown", start)
		main!.addEventListener("click", pick, true)
	})
	onBeforeUnmount(() => {
		end?.(true)
		main?.removeEventListener("pointerdown", start)
		main?.removeEventListener("click", pick, true)
	})
	return { box, active }
}

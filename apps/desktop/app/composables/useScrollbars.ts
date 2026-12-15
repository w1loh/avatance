export function useScrollbars() {
	const timers = new WeakMap<HTMLElement, ReturnType<typeof setTimeout>>()
	function show(event: Event) {
		const el = event.target
		if (!(el instanceof HTMLElement)) return
		if (el.dataset.scrolling !== "on") el.dataset.scrolling = "on"
		clearTimeout(timers.get(el))
		timers.set(
			el,
			setTimeout(() => {
				el.dataset.scrolling = "off"
			}, 800),
		)
	}
	onMounted(() => document.addEventListener("scroll", show, { capture: true, passive: true }))
	onBeforeUnmount(() => document.removeEventListener("scroll", show, true))
}

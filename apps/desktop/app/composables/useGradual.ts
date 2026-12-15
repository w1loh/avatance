const STEP = 60

export function useGradual<T>(list: () => T[], reset?: () => unknown) {
	const shown = shallowRef<T[]>([])
	let drawn = new Set<T>()
	let idle = 0

	function advance() {
		cancelIdleCallback(idle)
		const items = list()
		let end = 0
		for (let added = 0; end < items.length && (drawn.has(items[end]!) || added++ < STEP); end++);
		shown.value = end < items.length ? items.slice(0, end) : items
		drawn = new Set(shown.value)
		if (end < items.length) idle = requestIdleCallback(advance, { timeout: 200 })
	}

	if (reset) {
		watch(reset, () => {
			drawn.clear()
			advance()
		})
	}
	watch(list, advance, { immediate: true })
	onBeforeUnmount(() => cancelIdleCallback(idle))
	return shown
}

const BUSY = "[role=dialog], [role=menu], [role=listbox]"
const TYPING = "input:not(.row-check), textarea, select, [contenteditable], [role=tab], [role=combobox]"

export function useListKeys(list: {
	ids: () => string[]
	marked: Ref<string[]>
	selected: Ref<string | null>
	remove: () => void
}) {
	const { stack } = useModals()

	async function move(event: KeyboardEvent) {
		const items = [...document.querySelectorAll<HTMLElement>("[data-mark]")]
		const at = items.findIndex((item) => item.dataset.mark === list.selected.value)
		if (at < 0) return
		const columns = items.filter((item) => item.offsetTop === items[0]!.offsetTop).length
		const step = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -columns, ArrowDown: columns }[event.key]!
		if (columns < 2 && Math.abs(step) === 1 && !/Up|Down/.test(event.key)) return
		event.preventDefault()
		const next = items[at + step]
		if (!next) return
		list.selected.value = next.dataset.mark!
		await nextTick()
		next.querySelector<HTMLElement>("button")?.focus({ preventScroll: true })
		next.scrollIntoView({ block: "nearest" })
	}

	function key(event: KeyboardEvent) {
		if (event.defaultPrevented || isComposing(event) || stack.value.length) return
		const target = event.target as HTMLElement
		if (target.closest(TYPING) || document.querySelector(BUSY)) return
		const { marked, selected } = list
		if (event.key === "Escape" && marked.value.length) {
			event.preventDefault()
			marked.value = []
		} else if (event.key.toLowerCase() === "a" && event.ctrlKey) {
			event.preventDefault()
			marked.value = list.ids()
		} else if (event.key === "Delete" && marked.value.length) {
			event.preventDefault()
			list.remove()
		} else if (target !== document.body && !target.closest("[data-mark]")) return
		else if (event.key === "Delete" && selected.value) {
			event.preventDefault()
			list.remove()
		} else if (event.key.startsWith("Arrow") && !event.ctrlKey && !event.shiftKey && !event.altKey)
			return move(event)
	}
	onMounted(() => window.addEventListener("keydown", key))
	onBeforeUnmount(() => window.removeEventListener("keydown", key))
}

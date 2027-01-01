export function useReorder(saved: () => string[], save: (ids: string[]) => Promise<unknown>) {
	const draft = shallowRef<string[] | null>(null)
	const dragged = ref<string | null>(null)
	const ids = computed(() => draft.value ?? saved())
	let saving: Promise<unknown> = Promise.resolve()

	function move(id: string, to: number) {
		const rest = ids.value.filter((one) => one !== id)
		if (to < 0 || to > rest.length || ids.value[to] === id) return false
		draft.value = rest.toSpliced(to, 0, id)
		return true
	}
	async function write(next: string[], before: Promise<unknown>) {
		await before
		await save(next)
		if (draft.value === next) draft.value = null
	}
	function commit() {
		if (draft.value) saving = write(draft.value, saving)
	}
	function start(event: DragEvent, id: string) {
		const row = (event.currentTarget as HTMLElement).closest("li")!
		event.dataTransfer!.effectAllowed = "move"
		event.dataTransfer!.setDragImage(row, 0, row.offsetHeight / 2)
		dragged.value = id
	}
	function hold(event: DragEvent) {
		if (dragged.value) event.preventDefault()
	}
	function over(id: string) {
		if (!dragged.value) return
		if (id !== dragged.value) move(dragged.value, ids.value.indexOf(id))
	}
	function drop(event: DragEvent) {
		if (!dragged.value) return
		event.preventDefault()
		dragged.value = null
		commit()
	}
	function end() {
		if (!dragged.value) return
		dragged.value = null
		draft.value = null
	}
	async function press(event: KeyboardEvent, id: string) {
		const step = { ArrowUp: -1, ArrowDown: 1 }[event.key]
		if (!step) return
		event.preventDefault()
		const handle = event.currentTarget as HTMLElement
		if (!move(id, ids.value.indexOf(id) + step)) return
		commit()
		await nextTick()
		handle.focus()
	}

	return { ids, dragged, start, hold, over, drop, end, press }
}

import type { Ref } from "vue"

export const markedOr = (id: string, marked: string[]) =>
	marked.length > 1 && marked.includes(id) ? [...marked] : [id]

export function useMarked(ids: () => string[], opened?: Ref<string | null>) {
	const marked = ref<string[]>([])
	const marquee = useMarquee(marked, opened)
	const markedIds = computed(() => new Set(marked.value))
	const allMarked = computed<boolean | "indeterminate">(() =>
		!marked.value.length ? false : marked.value.length === ids().length ? true : "indeterminate",
	)
	function mark(id: string) {
		marked.value = markedIds.value.has(id) ? marked.value.filter((m) => m !== id) : [...marked.value, id]
	}
	function toggleAll() {
		marked.value = allMarked.value === true ? [] : [...ids()]
	}
	watch(ids, (list) => {
		const known = new Set(list)
		if (marked.value.some((id) => !known.has(id))) marked.value = marked.value.filter((id) => known.has(id))
	})
	return { marked, marquee, markedIds, allMarked, mark, toggleAll }
}

export type ListLayout = "card" | "list"

export function useListLayout(key: string, initial: ListLayout) {
	const saved = localStorage.getItem(key)
	const layout = ref<ListLayout>(saved === "card" || saved === "list" ? saved : initial)
	watch(layout, (value) => localStorage.setItem(key, value))
	return layout
}

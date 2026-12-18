export function useProductOptions() {
	const { state } = useSync()
	const folders = computed(() => [
		{ label: "なし", value: null },
		...state.value!.folders.map((f) => ({ label: f.name, value: f.id, icon: `i-lucide-${f.icon}` })),
	])
	const kinds = computed(() => [
		{ label: "未設定", value: null },
		...state.value!.categories.map((c) => ({ label: c.name, value: c.id })),
	])
	return { folders, kinds }
}

import type { AvatarScope } from "~~/shared/types"

export const AVATAR_SCOPES: { label: string; value: AvatarScope }[] = [
	{ label: "アバター用", value: "wearable" },
	{ label: "アバター本体", value: "self" },
	{ label: "対象なし", value: "none" },
]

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
	const scopeOf = (categoryId: string | null): AvatarScope | null =>
		categoryId ? (state.value!.categories.find((c) => c.id === categoryId)?.avatarScope ?? "wearable") : null
	const takesAvatars = (categoryId: string | null) => (scopeOf(categoryId) ?? "wearable") === "wearable"
	const isAvatar = (categoryId: string | null) => scopeOf(categoryId) === "self"
	return { folders, kinds, takesAvatars, isAvatar }
}

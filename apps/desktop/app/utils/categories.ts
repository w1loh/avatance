import type { AvatarScope } from "~~/shared/types"

const CATEGORY_ICONS = [
	"i-lucide-user-round",
	"i-lucide-shirt",
	"i-lucide-scissors",
	"i-lucide-glasses",
	"i-lucide-footprints",
	"i-lucide-wand-sparkles",
	"i-lucide-palette",
	"i-lucide-wrench",
	"i-lucide-person-standing",
	"i-lucide-mountain",
	"i-lucide-package",
]

export const categoryIcon = (id: string | null) =>
	!id ? "i-lucide-package" : (/^0{14}\d\d$/.test(id) && CATEGORY_ICONS[Number(id) - 1]) || "i-lucide-shapes"

export const AVATAR_SCOPES: { label: string; value: AvatarScope }[] = [
	{ label: "アバター用", value: "wearable" },
	{ label: "アバター本体", value: "self" },
	{ label: "指定なし", value: "none" },
]

const scopeOf = (categoryId: string | null): AvatarScope | null =>
	categoryId ? (useSync().state.value?.categories.find((c) => c.id === categoryId)?.avatarScope ?? "wearable") : null

export const takesAvatars = (categoryId: string | null) => scopeOf(categoryId) !== "self"
export const isAvatar = (categoryId: string | null) => scopeOf(categoryId) === "self"
export const namesAvatar = (categoryId: string | null) => ["self", "none"].includes(scopeOf(categoryId) ?? "")
export const takesAvatarsNamed = (name: string) =>
	takesAvatars(useSync().state.value?.categories.find((c) => c.name === name)?.id ?? null)

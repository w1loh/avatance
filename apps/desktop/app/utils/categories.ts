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

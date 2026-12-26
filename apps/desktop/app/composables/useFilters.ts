import { LICENSE_TERM_OPTIONS } from "@avatance/shared"
import type { ProductSummary } from "~~/shared/types"

export type Facet = "avatars" | "tags" | "shops" | "licenses" | "projects" | "states"
export type Mode = "any" | "all"
export const FACETS: Record<Facet, string> = {
	avatars: "対応アバター",
	tags: "タグ",
	shops: "ショップ",
	licenses: "利用規約",
	projects: "プロジェクト",
	states: "状態",
}
export const FACET_ICONS: Record<Facet, string> = {
	avatars: "i-lucide-user-round",
	tags: "i-lucide-tag",
	shops: "i-lucide-store",
	licenses: "i-lucide-scale",
	projects: "i-lucide-box",
	states: "i-lucide-circle-dot",
}
export const facetNames = Object.keys(FACETS) as Facet[]
export const SCOPES = {
	all: "すべて",
	name: "商品名",
	shop: "ショップ",
	avatar: "対応アバター",
	tag: "タグ",
	file: "ファイル名",
	note: "メモ",
}
export const PERIODS: Record<number, string> = {
	0: "期間指定なし",
	7: "7日以内",
	30: "30日以内",
	90: "90日以内",
	365: "1年以内",
}

const EMPTY_LABELS: Partial<Record<Facet, string>> = { projects: "未使用" }
export const facetLabel = (facet: Facet, value: string) => value || (EMPTY_LABELS[facet] ?? "未設定")

const empty = () => ({ avatars: [], tags: [], shops: [], licenses: [], projects: [], states: [] })
const filters = reactive<Record<Facet, string[]>>(empty())
const modes = reactive<Record<Facet, Mode>>({
	avatars: "any",
	tags: "all",
	shops: "any",
	licenses: "all",
	projects: "any",
	states: "all",
})
const category = ref<string | null>(null)
const period = ref(0)
const scope = ref<keyof typeof SCOPES>("all")
const query = ref("")

const words = computed(() =>
	foldText(query.value)
		.split(/\s+/)
		.filter(Boolean)
		.map((word) =>
			word.length > 1 && word.startsWith("-") ? { text: word.slice(1), not: true } : { text: word, not: false },
		)
		.filter((word) => word.text !== "-"),
)

const { state, products } = useSync()
const { usage, need: needUsage } = useProjectUsage()
const categories = computed(() => state.value?.categories ?? [])
const avatars = computed(() => state.value?.avatars ?? [])
const indexes = computed(() => state.value?.indexes ?? [])
const categoryNames = computed(() => new Map(categories.value.map((c) => [c.id, c.name])))
const ownAvatars = computed(() => {
	const owned = new Map<string, string[]>()
	for (const { name, productId } of avatars.value)
		if (productId) owned.set(productId, [...(owned.get(productId) ?? []), name])
	return owned
})
const wearing = (p: ProductSummary) => [...new Set([...(ownAvatars.value.get(p.id) ?? []), ...p.avatars])]
const leads = computed(
	() => new Set(avatars.value.filter((a) => filters.avatars.includes(a.name)).map((a) => a.productId)),
)
const isLead = (p: ProductSummary) => leads.value.has(p.id)
const avatarAliases = computed(() => new Map(avatars.value.map((a) => [a.name, a.aliases])))

const indexStates = computed(() => {
	const states = new Map<string, string>()
	for (const { productId, releases } of indexes.value) {
		states.set(productId, releases[0]?.ready ? "最新" : releases.some((r) => r.ready) ? "更新あり" : "未取得")
	}
	return states
})

const texts = computed(
	() =>
		new Map(
			products.value.map((p) => {
				const fields = {
					name: [p.name],
					shop: [p.shop],
					avatar: wearing(p).flatMap((a) => [a, ...(avatarAliases.value.get(a) ?? [])]),
					tag: [...p.tags, ...p.sourceTags, categoryNames.value.get(p.categoryId ?? "") ?? ""],
					file: p.files,
					note: [p.note],
				}
				return [
					p,
					foldText((scope.value === "all" ? Object.values(fields).flat() : fields[scope.value]).join("\n")),
				]
			}),
		),
)

function values(p: ProductSummary, facet: Facet): string[] {
	if (facet === "avatars") return wearing(p)
	if (facet === "tags") return p.tags
	if (facet === "shops") return p.shop ? [p.shop] : []
	if (facet === "licenses") return p.licenses
	if (facet === "projects") return usage.value.get(p.id) ?? []
	const index = indexStates.value.get(p.id)
	return [
		...(index ? [index] : []),
		...(p.hasError ? ["Packages 導入不可"] : []),
		p.published ? "Packages 導入が有効" : "Packages 導入が無効",
		...(p.hasDraft ? ["下書きあり"] : []),
		p.kind === "indexed" ? "インデックス管理" : "手動管理",
		p.adult ? "R-18" : "全年齢",
		...(p.thumbnail ? [] : ["画像なし"]),
		...(p.note ? ["メモあり"] : []),
		...(p.kind === "manual" && (!p.checkedAt || Date.now() - Date.parse(p.checkedAt) > 30 * 86_400_000)
			? ["30日以上未確認"]
			: []),
	]
}

export interface FacetOption {
	name: string
	count: number
	group: string
	label: string
}

export function facetOptions(facet: Facet, counts: Map<string, number>): FacetOption[] {
	const order = (name: string) => LICENSE_TERM_OPTIONS.get(name)?.order ?? 0
	return [...counts]
		.map(([name, count]) => {
			const term = facet === "licenses" ? LICENSE_TERM_OPTIONS.get(name) : undefined
			return { name, count, group: term?.item ?? "", label: term?.level ?? facetLabel(facet, name) }
		})
		.sort(
			(a, b) =>
				Number(!a.name) - Number(!b.name) ||
				(facet === "states"
					? 0
					: facet === "licenses"
						? order(a.name) - order(b.name)
						: a.name.localeCompare(b.name, "ja")),
		)
}

function passes(p: ProductSummary, facet: Facet): boolean {
	const chosen = filters[facet]
	if (!chosen.length) return true
	const own = values(p, facet)
	const test = (value: string) => (value ? own.includes(value) : !own.length)
	return modes[facet] === "all" ? chosen.every(test) : chosen.some(test)
}

function matches(p: ProductSummary, except?: Facet | "category"): boolean {
	if (except !== "category" && category.value !== null && (p.categoryId ?? "") !== category.value) return false
	if (period.value && Date.now() - Date.parse(p.createdAt) > period.value * 86_400_000) return false
	if (facetNames.some((facet) => facet !== except && !passes(p, facet))) return false
	if (!words.value.length) return true
	const text = texts.value.get(p)!
	return words.value.every((word) => text.includes(word.text) !== word.not)
}

function toggle(facet: Facet, value: string) {
	const on = filters[facet].includes(value)
	const rest = modes[facet] === "all" ? filters[facet].filter((v) => !v === !value) : filters[facet]
	filters[facet] = on ? filters[facet].filter((v) => v !== value) : [...rest, value]
}

export function useFilters() {
	return {
		filters,
		modes,
		category,
		period,
		scope,
		query,
		values,
		isLead,
		matches,
		needUsage,
		indexStates,
		categoryNames,
		avatarAliases,
		toggle,
		narrow(facet: Facet, value: string) {
			toggle(facet, value)
			const { view, go } = useNav()
			if (view.value !== "all") go("all")
		},
		clear() {
			Object.assign(filters, empty())
			category.value = null
			period.value = 0
			query.value = ""
		},
	}
}

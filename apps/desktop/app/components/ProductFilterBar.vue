<script setup lang="ts">
import type { ProductSummary } from "~~/shared/types"

const props = defineProps<{ scope: ProductSummary[]; stocked: boolean }>()
const { organize } = useProductActions()
const { filters, category, period, matches, categoryNames, toggle, clear } = useFilters()
const periods = Object.entries(PERIODS).map(([days, label]) => ({ label, value: Number(days) }))
const active = computed(() => facetNames.flatMap((facet) => filters[facet].map((value) => ({ facet, value }))))
const tabs = computed(() => {
	const counts = new Map(props.scope.map((p) => [p.categoryId ?? "", 0]))
	const found = props.scope.filter((p) => matches(p, "category"))
	for (const { categoryId } of found) counts.set(categoryId ?? "", counts.get(categoryId ?? "")! + 1)
	const order = [...categoryNames.value.keys(), ""]
	return {
		total: found.length,
		items: order.filter((id) => counts.has(id)).map((id) => ({ id, count: counts.get(id)! })),
	}
})
const ALL = "all"
const NONE = "none"
const tab = computed({
	get: () => (category.value === null ? ALL : category.value || NONE),
	set: (value) => {
		category.value = value === ALL ? null : value === NONE ? "" : value
	},
})
const tabItems = computed(() => [
	{ label: "すべて", value: ALL, icon: "i-lucide-boxes", count: tabs.value.total },
	...tabs.value.items.map((t) => ({
		label: categoryNames.value.get(t.id) ?? "種類未設定",
		value: t.id || NONE,
		icon: t.id ? categoryIcon(t.id) : "i-lucide-circle-dashed",
		count: t.count,
	})),
])
function dropCategory(event: DragEvent) {
	const ids = readDraggedIds(event)
	const tabs = (event.currentTarget as HTMLElement).querySelectorAll("[role=tab]")
	const at = [...tabs].indexOf((event.target as Element).closest("[role=tab]")!)
	if (!ids || at < 1) return
	const { value } = tabItems.value[at]!
	const categoryId = value === NONE ? null : value
	event.preventDefault()
	return organize(ids, { categoryId }, "種類を変更しました。")
}
</script>

<template>
	<div v-if="stocked" class="filter-bar">
		<div class="tabs">
			<SideScroll>
				<UTabs
					v-model="tab"
					:items="tabItems"
					:content="false"
					variant="link"
					aria-label="種類"
					@dragover.prevent
					@drop="dropCategory"
				>
					<template #trailing="{ item }"><small>{{ item.count }}</small></template>
				</UTabs>
			</SideScroll>
			<HelpTip
				text="商品の種類です。拡張を接続したブラウザで BOOTH からダウンロードするか、商品ページを開くと、自動で設定します。商品の詳細または一括操作で変更可能です。項目の追加、編集、削除は設定で行ってください。"
			/>
		</div>
		<SideScroll class="menus">
			<FilterMenu v-for="f in facetNames" :key="f" :facet="f" :products="scope" />
			<SelectField
				v-model="period"
				:items="periods"
				icon="i-lucide-calendar"
				variant="ghost"
				class="w-38"
				:class="{ 'bg-accented': period }"
				aria-label="追加した期間"
			/>
		</SideScroll>
	</div>

	<SideScroll v-if="active.length || period" class="active-filters">
		<span class="note">絞り込み</span>
		<UButton
			v-if="period"
			size="xs"
			variant="soft"
			trailing-icon="i-lucide-x"
			aria-label="期間を解除"
			@click="period = 0"
			><small>追加</small>{{ PERIODS[period] }}</UButton
		>
		<UButton
			v-for="f in active"
			size="xs"
			variant="soft"
			trailing-icon="i-lucide-x"
			:key="f.facet + f.value"
			:aria-label="`${FACETS[f.facet]}: ${facetLabel(f.facet, f.value)} を解除`"
			@click="toggle(f.facet, f.value)"
			><small>{{ FACETS[f.facet] }}</small>{{ facetLabel(f.facet, f.value) }}</UButton
		>
		<UButton variant="link" class="text-muted" @click="clear">すべて解除</UButton>
	</SideScroll>
</template>

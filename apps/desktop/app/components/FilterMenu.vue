<script setup lang="ts">
import type { ProductSummary } from "~~/shared/types"

const props = defineProps<{ facet: Facet; products: ProductSummary[] }>()
const { filters, modes, toggle, values, matches, needUsage } = useFilters()
const text = ref("")
const open = ref(false)

const items = computed(() => {
	if (!open.value) return []
	const counts = new Map<string, number>(filters[props.facet].map((v) => [v, 0]))
	for (const p of props.products) for (const v of values(p, props.facet)) if (!counts.has(v)) counts.set(v, 0)
	if (props.facet !== "states" && props.products.some((p) => !values(p, props.facet).length)) counts.set("", 0)
	for (const p of props.products.filter((p) => matches(p, modes[props.facet] === "all" ? undefined : props.facet))) {
		const own = values(p, props.facet)
		for (const v of own.length ? own : [""]) if (counts.has(v)) counts.set(v, counts.get(v)! + 1)
	}
	return facetOptions(props.facet, counts)
})
const found = computed(() =>
	items.value.filter((i) => foldText(i.name || i.label).includes(foldText(text.value.trim()))),
)
const groups = computed(() => {
	const list: { title: string; items: FacetOption[] }[] = []
	for (const i of found.value) {
		const last = list.at(-1)
		if (last?.title === i.group) last.items.push(i)
		else list.push({ title: i.group, items: [i] })
	}
	return list
})

watch(open, (on) => {
	text.value = ""
	if (on && props.facet === "projects") needUsage()
})
</script>

<template>
	<UPopover v-model:open="open" :content="{ align: 'start', sideOffset: 4 }">
		<UButton
			:icon="FACET_ICONS[facet]"
			variant="ghost"
			:active="!!filters[facet].length"
			active-variant="soft"
			class="menu-button px-2"
			trailing-icon="i-lucide-chevron-down"
		>
			{{ FACETS[facet] }}<strong v-if="filters[facet].length">{{ filters[facet].length }}</strong>
		</UButton>
		<template #content>
			<div class="menu" role="group" :aria-label="`${FACETS[facet]}で絞り込み`">
				<UInput
					v-model="text"
					type="search"
					icon="i-lucide-search"
					:placeholder="`${FACETS[facet]}を検索`"
					:aria-label="`${FACETS[facet]}を検索`"
				/>
				<UFieldGroup v-if="facet !== 'shops'" aria-label="複数選択時の条件">
					<UButton
						v-for="(name, mode) in { any: 'いずれかに該当', all: 'すべてに該当' }"
						:key="mode"
						class="flex-1 justify-center"
						:active="modes[facet] === mode"
						:aria-pressed="modes[facet] === mode"
						active-variant="solid"
						@click="modes[facet] = mode"
						>{{ name }}</UButton
					>
				</UFieldGroup>
				<div class="menu-items">
					<div
						v-for="g in groups"
						:key="g.title"
						class="menu-group"
						role="group"
						:aria-label="g.title || undefined"
					>
						<small v-if="g.title" class="menu-group-title">{{ g.title }}</small>
						<UCheckbox
							v-for="i in g.items"
							:key="i.name"
							:model-value="filters[facet].includes(i.name)"
							:ui="{ label: 'flex gap-2' }"
							@update:model-value="toggle(facet, i.name)"
						>
							<template #label
								><span class="flex-1 wrap-anywhere" :class="{ 'text-muted': !i.name }">{{
									i.label
								}}</span
								><small>{{ i.count }}</small></template
							>
						</UCheckbox>
					</div>
					<p v-if="!found.length" class="note">一致する項目がありません。</p>
				</div>
				<UButton v-if="filters[facet].length" class="justify-center" @click="filters[facet] = []"
					>選択を解除</UButton
				>
			</div>
		</template>
	</UPopover>
</template>

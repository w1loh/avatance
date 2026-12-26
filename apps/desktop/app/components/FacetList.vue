<script setup lang="ts">
import type { ProductSummary } from "~~/shared/types"

const props = defineProps<{
	facet: "avatars" | "tags"
	products: ProductSummary[]
	names: string[]
	help: string
	empty: string
}>()
const emit = defineEmits<{ drop: [event: DragEvent, value: string] }>()
const { filters, narrow, values } = useFilters()
const { state, product } = useSync()
const LIMIT = 8
const text = ref("")
const all = ref(false)
const over = ref("")

const items = computed(() => {
	const counts = new Map([...props.names, ...filters[props.facet].filter(Boolean)].map((v) => [v, 0]))
	for (const value of props.products.flatMap((p) => values(p, props.facet)))
		counts.set(value, (counts.get(value) ?? 0) + 1)
	return [...counts]
		.map(([name, count]) => ({ name, count }))
		.sort((a, b) => b.count - a.count || a.name.localeCompare(b.name, "ja"))
})
const found = computed(() => items.value.filter((i) => foldText(i.name).includes(foldText(text.value.trim()))))
const shown = computed(() =>
	all.value || text.value
		? found.value
		: found.value.filter((i, n) => n < LIMIT || filters[props.facet].includes(i.name)),
)
const tagIcons = computed(() => new Map(state.value?.tags.map((t) => [t.name, t.icon])))
const bodies = computed(
	() =>
		new Map(
			props.facet === "avatars" ? state.value?.avatars.map((a) => [a.name, product(a.productId)] as const) : [],
		),
)
const icon = (name: string) =>
	props.facet === "tags" ? `i-lucide-${tagIcons.value.get(name) ?? "tag"}` : FACET_ICONS.avatars
const none = computed(() => props.products.filter((p) => !values(p, props.facet).length).length)

const choose = (value: string) => narrow(props.facet, value)
</script>

<template>
	<section>
		<div class="side-head">
			<span>{{ FACETS[facet] }}<HelpTip :text="help" /></span>
		</div>
		<p v-if="!items.length" class="side-note">{{ empty }}</p>
		<template v-else>
			<UInput
				v-if="items.length > 5"
				v-model="text"
				type="search"
				icon="i-lucide-search"
				class="px-1 pb-1"
				:placeholder="`${FACETS[facet]}を検索`"
				:aria-label="`${FACETS[facet]}を検索`"
				@keydown.esc="text = ''"
			/>
			<NavButton
				v-for="i in shown"
				:key="i.name"
				:icon="icon(i.name)"
				:image="thumbUrl(bodies.get(i.name)?.thumbnail)"
				:blur="isBlurred(bodies.get(i.name))"
				:label="i.name"
				:count="i.count"
				:active="filters[facet].includes(i.name)"
				pressed
				:over="over === i.name"
				:data-menu="`${facet}:${i.name}`"
				@click="choose(i.name)"
				@dragover.prevent="over = i.name"
				@dragleave="over = ''"
				@drop="((over = ''), emit('drop', $event, i.name))"
			/>
			<p v-if="!shown.length" class="side-note">一致する項目がありません。</p>
			<NavButton
				v-if="none && !text"
				label="未設定"
				dim
				:count="none"
				:active="filters[facet].includes('')"
				pressed
				@click="choose('')"
			/>
			<NavButton
				v-if="!text && items.length > LIMIT"
				:label="all ? '一部のみ表示' : `すべて表示（${items.length}）`"
				dim
				@click="all = !all"
			/>
		</template>
	</section>
</template>

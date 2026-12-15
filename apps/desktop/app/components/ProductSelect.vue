<script setup lang="ts">
import type { ProductSummary } from "~~/shared/types"

const props = defineProps<{ products: ProductSummary[] }>()
const model = defineModel<string>({ required: true })
const NEW = "new"
const text = ref("")
const items = computed(() =>
	[
		{ label: "新規登録", id: NEW },
		...props.products.map((p) => ({ label: p.shop ? `${p.name}（${p.shop}）` : p.name, id: p.id })),
	].filter((item) => foldText(item.label).includes(foldText(text.value.trim()))),
)
const name = computed(() => props.products.find((p) => p.id === model.value)?.name ?? "新規登録")
</script>

<template>
	<USelectMenu
		v-model:search-term="text"
		:items="items"
		value-key="id"
		ignore-filter
		:search-input="{ placeholder: '商品を検索' }"
		:model-value="model || NEW"
		@update:model-value="model = $event === NEW ? '' : $event"
	>
		<span class="truncate">{{ name }}</span>
	</USelectMenu>
</template>

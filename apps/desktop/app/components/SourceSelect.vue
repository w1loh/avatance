<script setup lang="ts">
import type { MigrationSource } from "~~/shared/types"

const props = defineProps<{ sources: MigrationSource[]; disabled?: boolean }>()
const model = defineModel<string>({ required: true })
const REASONS = {
	id: "パッケージ ID が同じため、移行が必要です。",
	file: "販売者が公開しているファイルと、同じファイルを登録済みの商品です。",
	item: "BOOTH の商品番号が同じです。購入したバリエーションが同じか、確認してください。",
}
const text = ref("")
const title = (s: MigrationSource) => [s.name, s.packageName].filter(Boolean).join(" / ")
const items = computed(() =>
	props.sources
		.map((s) => ({ label: s.shop ? `${title(s)}（${s.shop}）` : title(s), id: s.packageId }))
		.filter((item) => foldText(item.label).includes(foldText(text.value.trim()))),
)
const current = computed(() => props.sources.find((s) => s.packageId === model.value))
const note = computed(() =>
	current.value?.reason
		? REASONS[current.value.reason]
		: current.value
			? "同じファイルは検出されていません。商品に誤りがないか、確認してください。"
			: props.sources.length
				? "同じファイルは検出されていません。移行する場合は商品を選択してください。"
				: "同じファイルの有無を確認中…",
)
</script>

<template>
	<div class="source">
		<USelectMenu
			v-model="model"
			v-model:search-term="text"
			:items="items"
			value-key="id"
			ignore-filter
			:disabled="disabled"
			:search-input="{ placeholder: '商品を検索' }"
			aria-label="移行元の商品"
		>
			<span class="truncate">{{ current ? title(current) : "移行元の商品を選択" }}</span>
		</USelectMenu>
		<p class="note">{{ note }}</p>
	</div>
</template>

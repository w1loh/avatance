<script setup lang="ts">
import type { ProductSummary } from "~~/shared/types"
import type { Tone } from "~/types"

const props = defineProps<{ product: ProductSummary; index?: string; lead?: boolean; label?: boolean }>()
const badges = computed(() => {
	const list: { text: string; tone: Tone }[] = []
	if (props.lead) list.push({ text: "アバター本体", tone: "info" })
	if (props.index) list.push({ text: props.index, tone: props.index === "更新あり" ? "warn" : "muted" })
	if (props.product.hasDraft) list.push({ text: "下書き", tone: "warn" })
	if (props.product.hasError) list.push({ text: "Packages 導入不可", tone: "muted" })
	else if (props.product.published) list.push({ text: "Packages", tone: "ok" })
	return list
})
</script>

<template>
	<span class="states"
		><span v-if="label && product.latestLabel" class="state">{{ product.latestLabel }}</span
		><span v-for="b in badges" :key="b.text" class="state" :data-tone="b.tone">{{ b.text }}</span></span
	>
</template>

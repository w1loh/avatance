<script setup lang="ts">
import type { Package } from "~~/shared/types"

const props = defineProps<{ packages: Package[] }>()
const model = defineModel<string>({ required: true })
const items = computed(() =>
	props.packages.map((p) => ({ label: p.shared ? `${p.name}（共有）` : p.name, value: p.id })),
)
</script>

<template>
	<SelectField
		v-if="packages.length > 1"
		v-model="model"
		:items="items"
		icon="i-lucide-package"
		aria-label="パッケージの切替"
	/>
</template>

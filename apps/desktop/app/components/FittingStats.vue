<script setup lang="ts">
import type { FittingState } from "~/composables/useFitting"

const props = defineProps<{ fitting: FittingState }>()
const { garments, figures } = props.fitting
const sources = computed(() =>
	garments.value.flatMap(({ productId, edits }) => {
		const figure = figures.get(productId)
		return figure?.stats ? [{ id: productId, stats: figure.stats, shown: shownParts(figure, edits) }] : []
	}),
)
</script>

<template>
	<ModelStatsTable v-if="sources.length" :sources="sources" />
</template>

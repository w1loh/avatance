<script setup lang="ts">
import type { FittingState } from "~/composables/useFitting"

const props = defineProps<{ fitting: FittingState }>()
const { garments, figures, frames } = props.fitting
const sources = computed(() =>
	garments.value.flatMap(({ productId }) => {
		const figure = figures.get(productId)
		const shown = figure && frames.get(figure)?.shown
		return figure?.stats ? [{ id: productId, stats: figure.stats, shown }] : []
	}),
)
</script>

<template>
	<ModelStatsTable v-if="sources.length" :sources="sources" />
</template>

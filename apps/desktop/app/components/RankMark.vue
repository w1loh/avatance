<script setup lang="ts">
import type { Rank } from "~/utils/stats"

defineProps<{ rank: Rank }>()
const ICONS: Record<Rank, string> = {
	Excellent: "i-lucide-sparkles",
	Good: "i-lucide-thumbs-up",
	Medium: "i-lucide-minus",
	Poor: "i-lucide-trending-down",
	"Very Poor": "i-lucide-triangle-alert",
}
</script>

<template>
	<UIcon class="rank" :name="ICONS[rank]" :data-rank="rank" aria-hidden="true" />
</template>

<style scoped>
.rank {
	flex: none;
	font-size: 1.2em;
	vertical-align: -0.2em;
	color: var(--ok);
	&[data-rank="Medium"] {
		color: var(--warn);
	}
	&:is([data-rank="Poor"], [data-rank="Very Poor"]) {
		color: var(--ui-error);
	}
}
</style>

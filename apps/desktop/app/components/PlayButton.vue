<script setup lang="ts">
const playing = defineModel<boolean>({ required: true })
const label = computed(() => (playing.value ? "一時停止" : "再生"))
</script>

<template>
	<UButton
		size="xs"
		color="neutral"
		variant="outline"
		:icon="playing ? 'i-lucide-pause' : 'i-lucide-play'"
		:aria-label="label"
		:title="label"
		@click="playing = !playing"
	/>
</template>

<script setup lang="ts">
defineProps<{ name: string; initial: number; value: number }>()
const emit = defineEmits<{ weigh: [name: string, value: number] }>()
</script>

<template>
	<div class="shape">
		<span :title="name">{{ name }}</span><small>{{ Math.round(value) }}</small>
		<USlider
			size="xs"
			:model-value="value"
			:min="Math.min(0, initial)"
			:max="Math.max(100, initial)"
			:aria-label="name"
			@update:model-value="emit('weigh', name, $event as number)"
		/>
	</div>
</template>

<script setup lang="ts" generic="T">
const props = defineProps<{ items: { label: string; value: T; icon?: string }[] }>()
const model = defineModel<T>({ required: true })
const options = computed(() => props.items.map(({ label, icon }, value) => ({ label, icon, value })))
const index = computed(() => props.items.findIndex((item) => item.value === model.value))
</script>

<template>
	<USelect
		:items="options"
		:model-value="index < 0 ? undefined : index"
		@update:model-value="model = items[$event as number]!.value"
	/>
</template>

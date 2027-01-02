<script setup lang="ts">
defineProps<{ icon: string }>()
const model = defineModel<boolean>({ required: true })
</script>

<template>
	<UButton
		size="xs"
		color="neutral"
		variant="outline"
		:icon="icon"
		active-variant="soft"
		:active="model"
		:aria-pressed="model"
		@click="model = !model"
		><slot
	/></UButton>
</template>

<script setup lang="ts">
defineProps<{ label: string; tip?: string }>()
const model = defineModel<boolean>({ required: true })
</script>

<template>
	<UCheckbox v-model="model"
		><template #label>{{ label }}<HelpTip v-if="tip" :text="tip" /></template
	></UCheckbox>
</template>

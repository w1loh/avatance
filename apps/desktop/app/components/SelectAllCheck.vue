<script setup lang="ts">
defineProps<{ state: boolean | "indeterminate" }>()
const emit = defineEmits<{ toggle: [] }>()
</script>

<template>
	<UCheckbox label="すべて選択" :model-value="state" @update:model-value="emit('toggle')" />
</template>

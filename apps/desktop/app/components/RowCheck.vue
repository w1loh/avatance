<script setup lang="ts">
defineProps<{ checked: boolean; label: string }>()
defineEmits<{ change: [on: boolean] }>()
</script>

<template>
	<input
		type="checkbox"
		class="row-check"
		:checked="checked"
		:aria-label="label"
		@change="$emit('change', ($event.target as HTMLInputElement).checked)"
	/>
</template>

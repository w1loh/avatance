<script setup lang="ts">
defineProps<{ text: string }>()
</script>

<template>
	<UTooltip :text="text" :delay-duration="80" disable-closing-trigger :content="{ sideOffset: 6 }">
		<button type="button" class="help" :aria-label="text" @click.prevent.stop>?</button>
	</UTooltip>
</template>

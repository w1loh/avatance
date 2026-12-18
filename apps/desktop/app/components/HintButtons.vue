<script setup lang="ts">
defineProps<{ items: string[]; all?: boolean }>()
defineEmits<{ add: [names: string[]] }>()
</script>

<template>
	<div class="hints">
		<UButton v-for="t in items" :key="t" variant="link" class="text-muted" @click="$emit('add', [t])"
			>＋{{ t }}</UButton
		><UButton v-if="all && items.length > 1" variant="link" class="text-muted" @click="$emit('add', items)"
			>すべて追加</UButton
		>
	</div>
</template>

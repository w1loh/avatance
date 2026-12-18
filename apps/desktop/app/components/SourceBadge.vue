<script setup lang="ts">
defineProps<{ source: string }>()
</script>

<template>
	<UTooltip :text="`${source} から自動で入力しました。`"><span class="badge source">{{ source }}</span></UTooltip>
</template>

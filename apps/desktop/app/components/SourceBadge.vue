<script setup lang="ts">
defineProps<{ source: string }>()
</script>

<template>
	<UTooltip :text="`${source} から自動で入力しました。`"
		><span class="source-dot" tabindex="0" role="img" :aria-label="`${source} から自動入力`"
	/></UTooltip>
</template>

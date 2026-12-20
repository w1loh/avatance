<script setup lang="ts">
const props = defineProps<{ id: string; name: string; favorite: boolean }>()
const label = computed(() => (props.favorite ? "お気に入りから外す" : "お気に入りに追加"))
const toggle = () => useProjectActions().setFavorite(props.id, !props.favorite)
</script>

<template>
	<UTooltip :text="label"
		><UButton
			icon="i-lucide-star"
			variant="ghost"
			:class="favorite ? 'text-(--warn)' : 'text-muted'"
			:aria-pressed="favorite"
			:aria-label="`${name} を${label}`"
			@click.stop="toggle"
	/></UTooltip>
</template>

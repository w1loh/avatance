<script setup lang="ts">
const props = defineProps<{ id: string; name: string; favorite: boolean }>()
const { attempt } = useNotice()
const label = computed(() => (props.favorite ? "お気に入りから外す" : "お気に入りに追加"))
const toggle = () => attempt(() => api("PATCH", `/projects/${props.id}`, { favorite: !props.favorite }))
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

<script setup lang="ts">
import type { ContextMenuItem } from "@nuxt/ui"

const props = defineProps<{ items: (key: string) => ContextMenuItem[][] }>()
const current = shallowRef<ContextMenuItem[][]>([])

function pick(event: MouseEvent) {
	const target = (event.target as Element).closest<HTMLElement>("[data-menu], [data-mark]")
	const key = target?.dataset.menu ?? target?.dataset.mark
	current.value = key === undefined ? [] : props.items(key).filter((group) => group.length)
	if (current.value.length) return
	event.preventDefault()
	event.stopPropagation()
}
</script>

<template>
	<UContextMenu :items="current" :ui="{ content: 'min-w-52 max-w-80' }"><slot :pick="pick" /></UContextMenu>
</template>

<script setup lang="ts">
import type { FileAction, FileNode } from "~/composables/useFileTree"

const props = defineProps<{ node: FileNode; folder: string; busy: string }>()
const emit = defineEmits<{ act: [action: FileAction] }>()
const items = useFileActions(
	() => props,
	(action) => emit("act", action),
)
</script>

<template>
	<UDropdownMenu :items="items" :content="{ align: 'end' }" :ui="{ content: 'w-80' }">
		<UButton size="xs" icon="i-lucide-ellipsis" trailing-icon="i-lucide-chevron-down" :loading="!!busy"
			>操作</UButton
		>
	</UDropdownMenu>
</template>

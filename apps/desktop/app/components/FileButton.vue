<script setup lang="ts">
const emit = defineEmits<{ choose: [files: File[]] }>()
defineProps<{ accept?: string; single?: boolean }>()

function change(event: Event) {
	const input = event.target as HTMLInputElement
	const files = [...(input.files ?? [])]
	input.value = ""
	emit("choose", files)
}
</script>

<template>
	<UButton icon="i-lucide-file-plus" as="label" class="file-button"
		><slot>ファイルを選択</slot><input type="file" :multiple="!single" :accept="accept" @change="change"
	/></UButton>
</template>

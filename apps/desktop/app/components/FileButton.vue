<script setup lang="ts">
const emit = defineEmits<{ choose: [files: File[]] }>()
defineProps<{ accept?: string }>()

function change(event: Event) {
	const input = event.target as HTMLInputElement
	const files = [...(input.files ?? [])]
	input.value = ""
	emit("choose", files)
}
</script>

<template>
	<UButton icon="i-lucide-file-plus" as="label" class="file-button"
		>ファイルを選択<input type="file" multiple :accept="accept" @change="change"
	/></UButton>
</template>

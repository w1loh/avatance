<script setup lang="ts">
const emit = defineEmits<{ choose: [file: File] }>()

function change(event: Event) {
	const input = event.target as HTMLInputElement
	const file = input.files?.[0]
	input.value = ""
	if (file) emit("choose", file)
}
</script>

<template>
	<input type="file" accept="image/png,image/jpeg,image/webp" aria-label="画像を選択" @change="change" />
</template>

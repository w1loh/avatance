<script setup lang="ts">
const props = defineProps<{ text: string; label: string }>()
const copyText = useCopy()
const copied = ref(false)
let timer: ReturnType<typeof setTimeout> | undefined

async function copy() {
	if (!(await copyText(props.text))) return
	copied.value = true
	clearTimeout(timer)
	timer = setTimeout(() => {
		copied.value = false
	}, 2000)
}
onBeforeUnmount(() => clearTimeout(timer))
</script>

<template>
	<UButton :icon="copied ? 'i-lucide-check' : 'i-lucide-copy'" :aria-label="label" @click="copy"
		><slot>コピー</slot></UButton
	>
</template>

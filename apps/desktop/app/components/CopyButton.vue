<script setup lang="ts">
const props = defineProps<{ text: string; label: string }>()
const { toast } = useNotice()
const copied = ref(false)
let timer: ReturnType<typeof setTimeout> | undefined

async function copy() {
	try {
		await navigator.clipboard.writeText(props.text)
		copied.value = true
		clearTimeout(timer)
		timer = setTimeout(() => {
			copied.value = false
		}, 2000)
	} catch {
		toast("コピーできません。文字を選択してコピーしてください。", true)
	}
}
onBeforeUnmount(() => clearTimeout(timer))
</script>

<template>
	<UButton :icon="copied ? 'i-lucide-check' : 'i-lucide-copy'" :aria-label="label" @click="copy"
		><slot>コピー</slot></UButton
	>
</template>

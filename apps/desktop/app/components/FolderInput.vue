<script setup lang="ts">
defineOptions({ inheritAttrs: false })
defineProps<{ title: string }>()
const path = defineModel<string>({ required: true })
const { tryRead } = useNotice()
const busy = ref(false)

async function choose(title: string) {
	busy.value = true
	const found = await tryRead(() =>
		api<{ path: string | null }>("POST", "/folder", { title, start: path.value.trim() }),
	)
	if (found.value?.path) path.value = found.value.path
	busy.value = false
}
</script>

<template>
	<div class="folder-input">
		<UInput v-model="path" v-bind="$attrs" maxlength="1000" /><UButton
			icon="i-lucide-folder-search"
			:disabled="busy"
			@click="choose(title)"
			>参照</UButton
		>
	</div>
</template>

<script setup lang="ts">
const props = defineProps<{ value: string; area?: boolean; onChange?: (value: string) => unknown }>()
const text = ref(props.value)
let focused = false
let saving: Promise<unknown> = Promise.resolve()

watch(
	() => props.value,
	(value) => {
		if (!focused) text.value = value
	},
)
async function sync() {
	await saving.catch(() => {})
	if (!focused) text.value = props.value
}
function change() {
	saving = Promise.resolve(props.onChange?.(text.value))
	return sync()
}
function blur() {
	focused = false
	return sync()
}
</script>

<template>
	<UTextarea v-if="area" v-model="text" @focusin="focused = true" @change="change" @blur="blur" />
	<UInput v-else v-model="text" @focusin="focused = true" @change="change" @blur="blur" />
</template>

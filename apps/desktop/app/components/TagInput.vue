<script setup lang="ts">
defineOptions({ inheritAttrs: false })
const model = defineModel<string[]>({ required: true })
defineProps<{ suggestions?: string[]; label: string; placeholder?: string }>()
const DELIMITER = /[,、]/
const listId = useId()

function update(values: string[]) {
	model.value = [
		...new Set(
			values
				.flatMap((v) => v.split(DELIMITER))
				.map((v) => v.trim())
				.filter(Boolean),
		),
	]
}
function enter(event: KeyboardEvent) {
	if (!(event.target as HTMLInputElement).value) event.preventDefault()
}
</script>

<template>
	<div>
		<UInputTags
			:model-value="model"
			:delimiter="DELIMITER"
			add-on-blur
			add-on-paste
			:list="listId"
			:aria-label="label"
			:placeholder="model.length ? '' : (placeholder ?? '入力して Enter')"
			v-bind="$attrs"
			@update:model-value="update($event as string[])"
			@keydown.enter="enter"
		/>
		<datalist :id="listId"><option v-for="s in suggestions" :key="s" :value="s" /></datalist>
	</div>
</template>

<script setup lang="ts">
import type { Actor } from "~/utils/clip"

const props = defineProps<{ actor: Actor; weights: number[] }>()
const emit = defineEmits<{ weigh: [name: string, value: number] }>()
const MAX_SHOWN = 40
const query = ref("")
const shapes = computed(() => {
	const word = foldText(query.value.trim())
	return [
		...new Map(
			props.actor.shapes.map((name, i) => [name, { initial: props.actor.weights[i]!, value: props.weights[i]! }]),
		),
	]
		.filter(([name]) => foldText(name).includes(word))
		.map(([name, weight]) => ({ name, ...weight }))
})
const weigh = (name: string, value: number) => emit("weigh", name, value)
</script>

<template>
	<div class="shapes">
		<UInput
			v-model="query"
			size="xs"
			type="search"
			icon="i-lucide-search"
			placeholder="シェイプキーを検索"
			aria-label="シェイプキーを検索"
		/>
		<FittingShape
			v-for="{ name, initial, value } in shapes.slice(0, MAX_SHOWN)"
			:key="name"
			:name="name"
			:initial="initial"
			:value="value"
			@weigh="weigh"
		/>
		<p v-if="!shapes.length" class="note">一致するシェイプキーがありません。</p>
		<p v-else-if="shapes.length > MAX_SHOWN" class="note">
			ほか{{ shapes.length - MAX_SHOWN }}件は検索で絞り込んでください。
		</p>
	</div>
</template>

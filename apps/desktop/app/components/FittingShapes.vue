<script setup lang="ts">
import { actorKey, type Actor, type Edits } from "~/utils/clip"

const props = defineProps<{ actor: Actor; edits: Edits["weights"] }>()
const emit = defineEmits<{ weigh: [name: string, value: number] }>()
const MAX_SHOWN = 40
const query = ref("")
const own = computed(() => props.edits.get(actorKey(props.actor)))
const shapes = computed(() => {
	const word = foldText(query.value.trim())
	return [...new Map(props.actor.shapes.map((name, i) => [name, props.actor.weights[i]!]))]
		.filter(([name]) => foldText(name).includes(word))
		.map(([name, initial]) => ({ name, initial }))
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
			v-for="{ name, initial } in shapes.slice(0, MAX_SHOWN)"
			:key="name"
			:name="name"
			:initial="initial"
			:value="own?.get(name) ?? initial"
			@weigh="weigh"
		/>
		<p v-if="!shapes.length" class="note">一致するシェイプキーがありません。</p>
		<p v-else-if="shapes.length > MAX_SHOWN" class="note">
			ほか{{ shapes.length - MAX_SHOWN }}件は検索で絞り込んでください。
		</p>
	</div>
</template>

<script setup lang="ts">
import { actorKey, type Actor, type Edits, type Frame } from "~/utils/clip"

const props = defineProps<{ actors: Actor[]; frame: Frame; edits: Edits }>()
const emit = defineEmits<{ edit: [run: (edits: Edits) => void] }>()
const selected = ref<string | null>(null)

const parts = computed(() => {
	const { shown, weights } = props.frame
	const found = new Map(
		props.actors.map((actor, i) => [actorKey(actor), { actor, shown: shown[i]!, weights: weights[i]! }]),
	)
	return [...found].map(([key, part]) => ({ key, name: part.actor.path.at(-1) || "本体", ...part }))
})
const edited = computed(() => props.edits.shown.size + props.edits.weights.size > 0)

const show = (key: string, on: boolean) => emit("edit", ({ shown }) => shown.set(key, on))
const weigh = (key: string, name: string, value: number) =>
	emit("edit", ({ weights }) => {
		if (!weights.has(key)) weights.set(key, new Map())
		weights.get(key)!.set(name, value)
	})
const reset = () =>
	emit("edit", ({ shown, weights }) => {
		shown.clear()
		weights.clear()
	})
</script>

<template>
	<div class="parts">
		<UButton v-if="edited" size="xs" variant="ghost" icon="i-lucide-undo-2" @click="reset">調整を元に戻す</UButton>
		<ul>
			<li v-for="{ key, name, actor, shown, weights } in parts" :key="key">
				<div class="part">
					<UCheckbox
						:model-value="shown"
						:label="name"
						:title="key"
						@update:model-value="show(key, !!$event)"
					/>
					<UButton
						v-if="actor.shapes.length"
						size="xs"
						variant="ghost"
						active-variant="soft"
						:active="selected === key"
						:aria-expanded="selected === key"
						:aria-label="`${name} のシェイプキー ${actor.shapes.length}件`"
						title="シェイプキー"
						icon="i-lucide-sliders-horizontal"
						@click="selected = selected === key ? null : key"
						>{{ actor.shapes.length }}</UButton
					>
				</div>
				<FittingShapes
					v-if="selected === key"
					:actor="actor"
					:weights="weights"
					@weigh="(shape, value) => weigh(key, shape, value)"
				/>
			</li>
		</ul>
	</div>
</template>

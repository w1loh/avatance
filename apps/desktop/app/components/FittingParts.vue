<script setup lang="ts">
import { actorKey, frameOf, type Actor, type Edits } from "~/utils/clip"

const props = defineProps<{ actors: Actor[]; edits: Edits }>()
const emit = defineEmits<{ edit: [change: (edits: Edits) => void] }>()
const MAX_SHAPES = 40
const selected = ref<string | null>(null)
const query = ref("")

const parts = computed(() => {
	const { shown } = frameOf(props.actors)
	const found = new Map(props.actors.map((actor, i) => [actorKey(actor), { actor, shown: shown[i]! }]))
	return [...found].map(([key, part]) => ({ key, name: part.actor.path.at(-1) || "本体", ...part }))
})
const isShown = (key: string, shown: boolean) => props.edits.shown[key] ?? shown
const shapes = computed(() => {
	const actor = parts.value.find((p) => p.key === selected.value)?.actor
	const word = foldText(query.value.trim())
	return (actor?.shapes ?? []).flatMap((name, i) =>
		foldText(name).includes(word) ? [{ name, weight: actor!.weights[i]! }] : [],
	)
})
const weightOf = ({ name, weight }: { name: string; weight: number }) =>
	props.edits.weights[selected.value!]?.[name] ?? weight
const edited = computed(() => Object.keys(props.edits.shown).length + Object.keys(props.edits.weights).length > 0)

const show = (key: string, on: boolean) =>
	emit("edit", (edits) => {
		edits.shown[key] = on
	})
function weigh(name: string, value: number) {
	const key = selected.value!
	emit("edit", (edits) => {
		;(edits.weights[key] ??= {})[name] = value
	})
}
const reset = () =>
	emit("edit", (edits) => {
		edits.shown = {}
		edits.weights = {}
	})
function select(key: string) {
	selected.value = selected.value === key ? null : key
	query.value = ""
}
</script>

<template>
	<div class="parts">
		<UButton v-if="edited" size="xs" variant="ghost" icon="i-lucide-undo-2" @click="reset">調整を元に戻す</UButton>
		<ul>
			<li v-for="{ key, name, actor, shown } in parts" :key="key">
				<div class="part">
					<UCheckbox
						:model-value="isShown(key, shown)"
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
						@click="select(key)"
						>{{ actor.shapes.length }}</UButton
					>
				</div>
				<div v-if="selected === key" class="shapes">
					<UInput
						v-model="query"
						size="xs"
						type="search"
						icon="i-lucide-search"
						placeholder="シェイプキーを検索"
						aria-label="シェイプキーを検索"
					/>
					<div v-for="shape in shapes.slice(0, MAX_SHAPES)" :key="shape.name" class="shape">
						<span :title="shape.name">{{ shape.name }}</span
						><small>{{ Math.round(weightOf(shape)) }}</small>
						<USlider
							size="xs"
							:model-value="weightOf(shape)"
							:min="Math.min(0, shape.weight)"
							:max="Math.max(100, shape.weight)"
							:aria-label="shape.name"
							@update:model-value="weigh(shape.name, $event as number)"
						/>
					</div>
					<p v-if="!shapes.length" class="note">一致するシェイプキーがありません。</p>
					<p v-else-if="shapes.length > MAX_SHAPES" class="note">
						ほか{{ shapes.length - MAX_SHAPES }}件は検索で絞り込んでください。
					</p>
				</div>
			</li>
		</ul>
	</div>
</template>

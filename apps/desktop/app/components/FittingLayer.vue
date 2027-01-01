<script setup lang="ts">
import type { FittingState } from "~/composables/useFitting"
import type { Garment } from "~/composables/useOutfit"
import { totalStats } from "~/utils/stats"

const props = defineProps<{ fitting: FittingState; garment: Garment; leads: boolean }>()
const open = ref(props.leads)
const { loadings, figures, change, edit, remove } = props.fitting
const { product } = useSync()
const summary = computed(() => product(props.garment.productId))
const name = computed(() => summary.value?.name ?? "")
const loading = computed(() => loadings.get(props.garment.productId))
const figure = computed(() => figures.get(props.garment.productId))
const load = computed(() => {
	const stats = figure.value?.stats
	if (!stats) return ""
	const { triangles, bits, missing, dynamic } = totalStats([{ id: "", stats }])
	const sync = bits || dynamic ? ` · 同期 ${bits}${dynamic ? "〜" : ""}ビット` : ""
	return `${triangles.toLocaleString("ja-JP")}${missing ? "〜" : ""}ポリゴン${sync}`
})
const status = computed(() => {
	const now = loading.value
	if (!now) return "読み込みを待機しています"
	if (now.problem.value) return ""
	return now.coloring.value ?? (now.figure.value ? "" : now.label.value)
})
const prefabs = computed(() =>
	props.garment.prefabs.map(({ package: pack, path }, value) => {
		const choice = assetChoice(path, value)
		return pack ? { ...choice, description: `${assetChoice(pack, 0).label}：${choice.description}` } : choice
	}),
)
const chosen = computed(() => props.garment.prefabs.indexOf(props.garment.prefab))
</script>

<template>
	<li>
		<div class="layer-head">
			<button type="button" :aria-expanded="open && !!figure" :disabled="!figure" @click="open = !open">
				<ProductCell :product="summary" :name="name" />
				<UIcon v-if="figure" name="i-lucide-chevron-right" />
			</button>
			<UButton
				v-if="!leads"
				size="xs"
				variant="ghost"
				icon="i-lucide-x"
				:aria-label="`${name} を外す`"
				title="外す"
				@click="remove(garment.productId)"
			/>
		</div>
		<USelectMenu
			v-if="prefabs.length > 1"
			size="xs"
			:items="prefabs"
			value-key="value"
			:filter-fields="['label', 'description']"
			:model-value="chosen"
			:search-input="{ placeholder: 'prefab を検索' }"
			:aria-label="`${name} の prefab`"
			@update:model-value="change(garment, garment.prefabs[$event]!)"
		/>
		<p v-if="loading?.problem.value" class="problem" role="alert">{{ loading.problem.value }}</p>
		<p v-else-if="status" class="note" role="status">{{ status }}</p>
		<p v-if="load" class="note">{{ load }}</p>
		<FittingParts
			v-if="open && figure"
			:actors="figure.actors"
			:edits="garment.edits"
			@edit="edit(garment, $event)"
		/>
	</li>
</template>

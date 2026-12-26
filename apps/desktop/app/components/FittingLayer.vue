<script setup lang="ts">
import type { FittingRoom, Garment } from "~/composables/useFitting"

const props = defineProps<{ fitting: FittingRoom; garment: Garment; leads: boolean; open: boolean }>()
const emit = defineEmits<{ toggle: [] }>()
const { loadings, figures, change, edit, remove } = props.fitting
const { product } = useSync()
const summary = computed(() => product(props.garment.productId))
const name = computed(() => summary.value?.name ?? "")
const loading = computed(() => loadings.get(props.garment.productId))
const figure = computed(() => figures.get(props.garment.productId))
const status = computed(() => {
	const now = loading.value
	if (!now) return "読み込みを待機しています"
	if (now.problem.value) return ""
	return now.coloring.value ?? (now.figure.value ? "" : now.label.value)
})
const prefabs = computed(() =>
	props.garment.prefabs.map(({ package: pack, path }, value) => {
		const at = path.lastIndexOf("/")
		const folder = path.slice(0, Math.max(at, 0))
		return {
			label: path.slice(at + 1).replace(/\.prefab$/i, ""),
			description: pack ? `${pack.split("/").pop()}：${folder}` : folder,
			value,
		}
	}),
)
const chosen = computed(() => props.garment.prefabs.indexOf(props.garment.prefab))
</script>

<template>
	<li>
		<div class="layer-head">
			<button type="button" :aria-expanded="open" :disabled="!figure" @click="emit('toggle')">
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
		<FittingParts
			v-if="open && figure"
			:key="figure.actors.length"
			:actors="figure.actors"
			:edits="garment.edits"
			@edit="edit(garment, $event)"
		/>
	</li>
</template>

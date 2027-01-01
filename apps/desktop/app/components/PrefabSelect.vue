<script setup lang="ts">
import type { FittingPrefab } from "~~/shared/types"

const props = defineProps<{ prefabs: FittingPrefab[]; name: string }>()
const model = defineModel<FittingPrefab | null>({ required: true })
const items = computed(() =>
	props.prefabs.map(({ package: pack, path }, value) => {
		const choice = assetChoice(path, value)
		return pack ? { ...choice, description: `${assetChoice(pack, 0).label}：${choice.description}` } : choice
	}),
)
const index = computed(() => props.prefabs.findIndex((prefab) => prefab === model.value))
</script>

<template>
	<USelectMenu
		v-if="items.length > 1"
		size="xs"
		:items="items"
		value-key="value"
		:filter-fields="['label', 'description']"
		:model-value="index < 0 ? undefined : index"
		:search-input="{ placeholder: 'prefab を検索' }"
		:aria-label="`${name} の prefab`"
		@update:model-value="model = prefabs[$event]!"
	/>
</template>

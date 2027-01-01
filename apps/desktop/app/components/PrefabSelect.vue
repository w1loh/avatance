<script setup lang="ts">
import type { FittingPrefab } from "~~/shared/types"

const props = defineProps<{ prefabs: FittingPrefab[]; chosen: FittingPrefab | null; name: string }>()
const emit = defineEmits<{ choose: [prefab: FittingPrefab] }>()
const items = computed(() =>
	props.prefabs.map(({ package: pack, path }, value) => {
		const choice = assetChoice(path, value)
		return pack ? { ...choice, description: `${assetChoice(pack, 0).label}：${choice.description}` } : choice
	}),
)
const index = computed(() => props.prefabs.findIndex((prefab) => prefab === props.chosen))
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
		@update:model-value="emit('choose', prefabs[$event]!)"
	/>
</template>

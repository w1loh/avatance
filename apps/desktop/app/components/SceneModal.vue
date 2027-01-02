<script setup lang="ts">
export interface SceneChoice {
	label: string
	value: string
	description?: string
}

defineProps<{ title: string; kind: string; width: number; choices: SceneChoice[] | null }>()
const emit = defineEmits<{ close: [] }>()
const model = defineModel<string>({ required: true })
</script>

<template>
	<BaseModal :title="title" :width="width" @close="emit('close')">
		<p v-if="!choices" class="empty" role="status">保存済みのシーンを読み取っています。</p>
		<p v-else-if="!model" class="empty"><slot name="empty" /></p>
		<div v-else class="scene">
			<FieldRow v-if="choices.length > 1" :label="kind"
				><USelectMenu
					v-model="model"
					class="w-full"
					:items="choices"
					value-key="value"
					:filter-fields="['label', 'description']"
					:search-input="{ placeholder: `${kind}を検索` }"
					:aria-label="kind"
			/></FieldRow>
			<slot />
		</div>
	</BaseModal>
</template>

<style scoped>
.scene {
	display: grid;
	gap: 12px;
}
.scene :deep(.model) {
	height: 45vh;
	overflow: hidden;
	border: 1px solid var(--line);
	border-radius: 2px;
}
</style>

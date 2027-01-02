<script setup lang="ts">
const props = defineProps<{ updates: number; checks: number; blocked: boolean; listed: boolean }>()
const emit = defineEmits<{ update: []; show: [] }>()
const text = computed(() => {
	const parts = [
		props.updates ? `更新できる商品が${props.updates}件` : "",
		props.checks ? `確認が必要な商品が${props.checks}件` : "",
	]
	return `${parts.filter(Boolean).join("、")}あります。`
})
</script>

<template>
	<div class="care">
		<UIcon name="i-lucide-circle-alert" />
		<p>{{ text }}</p>
		<UTooltip v-if="updates" text="更新のある Assets の商品を、手持ちの最新のバージョンでまとめて上書きします。"
			><UButton icon="i-lucide-circle-arrow-up" :disabled="blocked" @click="emit('update')"
				>すべて更新（{{ updates }}）</UButton
			></UTooltip
		>
		<UButton v-if="!listed" icon="i-lucide-list-filter" @click="emit('show')">対象を表示</UButton>
	</div>
</template>

<style scoped>
.care {
	display: flex;
	flex-wrap: wrap;
	align-items: center;
	gap: 8px;
	margin-top: 16px;
	padding: 8px 12px;
	border: 1px solid var(--line);
	border-left: 3px solid var(--warn);
	border-radius: 2px;
	p {
		flex: 1;
		min-width: 12em;
	}
	> .iconify {
		color: var(--warn);
	}
}
</style>

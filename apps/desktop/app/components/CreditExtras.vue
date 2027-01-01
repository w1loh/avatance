<script setup lang="ts">
import { CREDIT_EXTRA_LIMITS, type CreditExtra } from "~~/shared/types"
import type { CreditEntry } from "~/composables/useCreditExtras"

defineProps<{ entries: CreditEntry[] }>()
const emit = defineEmits<{ add: []; edit: [id: number, change: Partial<CreditExtra>]; remove: [id: number] }>()
const list = useTemplateRef<HTMLElement>("list")

async function add() {
	emit("add")
	await nextTick()
	list.value?.querySelector<HTMLInputElement>("li:last-child input")?.focus()
}
</script>

<template>
	<section class="extras">
		<div class="row">
			<h3>その他</h3>
			<HelpTip
				text="効果音や音楽など、照合で見つからないものを自由に記載できます。入力した内容はプロジェクトごとに保存します。名前が空欄の項目は載せません。"
			/>
			<span class="spacer" /><UButton
				icon="i-lucide-plus"
				:disabled="entries.length >= CREDIT_EXTRA_LIMITS.count"
				@click="add"
				>追加</UButton
			>
		</div>
		<ul v-if="entries.length" ref="list">
			<CreditExtraRow
				v-for="(entry, i) in entries"
				:key="entry.id"
				:entry="entry"
				:index="i"
				@edit="emit('edit', entry.id, $event)"
				@remove="emit('remove', entry.id)"
			/>
		</ul>
	</section>
</template>

<style scoped>
.extras {
	display: flex;
	flex-direction: column;
	gap: 8px;
	min-height: 0;
	ul {
		display: grid;
		gap: 12px;
		overflow: auto;
	}
}
</style>

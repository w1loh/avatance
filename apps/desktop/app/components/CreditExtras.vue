<script setup lang="ts">
import type { CreditEntry } from "~/composables/useCreditExtras"

const props = defineProps<{ entries: CreditEntry[] }>()
const emit = defineEmits<{ add: []; remove: [id: number] }>()
const list = useTemplateRef<HTMLElement>("list")

async function add() {
	emit("add")
	await nextTick()
	list.value?.querySelector<HTMLInputElement>("li:last-child input")?.focus()
}
const titleOf = (entry: CreditEntry) => entry.name.trim() || `${props.entries.indexOf(entry) + 1}件目`
</script>

<template>
	<section class="extras">
		<div class="row">
			<h3>その他</h3>
			<HelpTip
				text="効果音や音楽など、照合で見つからないものを自由に記載できます。入力した内容はプロジェクトごとに保存します。名前が空欄の項目は載せません。"
			/>
			<span class="spacer" /><UButton icon="i-lucide-plus" :disabled="entries.length >= 200" @click="add"
				>追加</UButton
			>
		</div>
		<ul v-if="entries.length" ref="list">
			<li v-for="entry in entries" :key="entry.id">
				<UInput
					v-model="entry.name"
					maxlength="200"
					placeholder="名前"
					:aria-label="`${titleOf(entry)}の名前`"
				/>
				<UInput v-model="entry.by" maxlength="200" placeholder="作者" :aria-label="`${titleOf(entry)}の作者`" />
				<UButton
					icon="i-lucide-x"
					variant="ghost"
					class="text-muted"
					:aria-label="`${titleOf(entry)}を削除`"
					@click="emit('remove', entry.id)"
				/>
				<UInput
					v-model="entry.url"
					class="url"
					maxlength="1000"
					placeholder="URL"
					:aria-label="`${titleOf(entry)}の URL`"
				/>
			</li>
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
	li {
		display: grid;
		grid-template-columns: minmax(0, 3fr) minmax(0, 2fr) auto;
		gap: 4px;
	}
	.url {
		grid-column: 1 / 3;
	}
}
</style>

<script setup lang="ts">
const props = defineProps<{ rows: CreditRow[]; marked: Set<string> }>()
defineEmits<{ mark: [key: string] }>()
const sections = computed(() => creditSections(props.rows))
</script>

<template>
	<div class="credit-list">
		<section v-for="section in sections" :key="section.kind">
			<h3>{{ section.title }}</h3>
			<ul>
				<li v-for="row in section.rows" :key="row.key">
					<label>
						<RowCheck
							:checked="marked.has(row.key)"
							:label="`${row.name} を選択`"
							@change="$emit('mark', row.key)"
						/>
						<span class="name">{{ row.name }}</span>
						<span class="note">{{ [row.by, row.version].filter(Boolean).join(" · ") }}</span>
					</label>
					<UTooltip v-if="row.credit === 'required'" :text="row.condition || 'クレジット表記が必要です。'"
						><span class="state" data-tone="warn" tabindex="0">表記が必要</span></UTooltip
					>
					<UTooltip
						v-else-if="row.credit === 'unknown'"
						text="利用規約を読み取れていません。商品ページや同梱の文書で確認してください。"
						><span class="state" data-tone="muted" tabindex="0">規約不明</span></UTooltip
					>
				</li>
			</ul>
		</section>
	</div>
</template>

<style scoped>
.credit-list {
	display: grid;
	grid-template-columns: minmax(0, 1fr);
	gap: 12px;
	h3 {
		margin-bottom: 4px;
	}
	ul {
		display: grid;
		grid-template-columns: minmax(0, 1fr);
		gap: 2px;
	}
	li {
		display: flex;
		align-items: center;
		gap: 8px;
	}
	label {
		display: flex;
		align-items: baseline;
		gap: 8px;
		flex: 1;
		min-width: 0;
		cursor: pointer;
	}
	.name,
	.note {
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}
	.name {
		flex-shrink: 0;
		max-width: 60%;
	}
}
</style>

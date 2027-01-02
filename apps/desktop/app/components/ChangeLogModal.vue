<script setup lang="ts">
import type { ChangeEntry } from "~/types"

const props = defineProps<{ entries: ChangeEntry[] }>()
const emit = defineEmits<{ close: [] }>()
const shown = shallowRef(props.entries[0]!)
</script>

<template>
	<BaseModal title="Change Log" :width="880" @close="emit('close')">
		<div class="change-history">
			<nav aria-label="バージョン">
				<UButton
					v-for="e in entries"
					:key="e.version"
					block
					variant="ghost"
					active-variant="soft"
					class="justify-between px-2.5"
					:active="e === shown"
					:aria-current="e === shown || undefined"
					@click="shown = e"
					><span>{{ e.version }}<span v-if="e.badge" class="badge">{{ e.badge }}</span></span
					><small>{{ formatDate(e.date) }}</small></UButton
				>
			</nav>
			<section :key="shown.version" tabindex="0" :aria-label="`バージョン ${shown.version}`">
				<LazyMarkdownView v-if="shown.notes" :text="shown.notes" />
				<p v-else class="note">変更点の記載はありません。</p>
			</section>
		</div>
	</BaseModal>
</template>

<style scoped>
.change-history {
	display: grid;
	grid-template-columns: 260px minmax(0, 1fr);
	gap: 20px;
	height: min(max(560px, 72vh), calc(100vh - 150px));
	> * {
		overflow: auto;
	}
	nav {
		display: grid;
		align-content: start;
		gap: 2px;
	}
	.badge {
		margin-left: 8px;
	}
}
.change-history :deep(.document) {
	padding: 0;
}
</style>

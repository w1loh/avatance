<script setup lang="ts">
import { isNewer } from "~~/shared/types"
import type { ChangeEntry } from "~/types"
import { version } from "../../package.json"

const { info, checking } = useUpdate()
const history = ref(false)
const entries = computed<ChangeEntry[]>(() =>
	(info.value?.releases ?? []).map((r) => {
		const newer = isNewer(r.version, version)
		return { ...r, newer, badge: r.version === version ? "使用中" : newer ? "新しいバージョン" : "" }
	}),
)
const recent = computed(() => {
	const newer = entries.value.filter((e) => e.newer)
	return newer.length ? newer : entries.value.slice(0, 1)
})
</script>

<template>
	<div class="pref">
		<h3>Change Log</h3>
		<div class="change-log">
			<FoldSection v-for="(e, i) in recent" :key="e.version" :open="i === 0">
				<template #title
					><span>バージョン {{ e.version }}<small>{{ formatDate(e.date) }}</small></span
					><span v-if="e.badge" class="badge">{{ e.badge }}</span></template
				>
				<LazyMarkdownView v-if="e.notes" :text="e.notes" />
				<p v-else class="note">変更点の記載はありません。</p>
			</FoldSection>
			<UButton v-if="entries.length > recent.length" icon="i-lucide-history" @click="history = true"
				>すべてのバージョンを表示</UButton
			>
			<p v-if="!entries.length" class="note">
				{{
					checking
						? "確認しています。"
						: info
							? "公開しているバージョンはまだありません。"
							: "更新を確認すると、変更点の一覧を表示します。"
				}}
			</p>
		</div>
		<ChangeLogModal v-if="history" :entries="entries" @close="history = false" />
	</div>
</template>

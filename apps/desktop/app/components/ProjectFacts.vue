<script setup lang="ts">
import type { BuildProgress, ProjectDetail } from "~~/shared/types"

const props = defineProps<{ detail: ProjectDetail; progress: BuildProgress | null }>()
const { attempt } = useNotice()
const project = computed(() => props.detail.project)
const scanned = computed(() => {
	if (props.progress) return `${props.progress.label}（${props.progress.percent}%）`
	const { scannedAt } = project.value
	return scannedAt
		? new Date(scannedAt).toLocaleString("ja-JP", { dateStyle: "medium", timeStyle: "short" })
		: "未照合"
})
const facts = computed(() => [
	["種類", projectKind(project.value.kind).label],
	["Unity", project.value.unity],
	["導入済みの商品", project.value.count === null ? "—" : `${project.value.count}件`],
	...(project.value.avatars.length ? [["アバター", project.value.avatars.join("、")]] : []),
])
const saveNote = (note: string) => attempt(() => api("PATCH", `/projects/${project.value.id}`, { note }))
</script>

<template>
	<div class="facts">
		<ProjectCover :project="project" />
		<div>
			<dl>
				<div v-for="[name, value] in facts" :key="name">
					<dt>{{ name }}</dt>
					<dd>{{ value }}</dd>
				</div>
				<div role="status">
					<dt>前回の照合</dt>
					<dd>{{ scanned }}</dd>
				</div>
			</dl>
			<DraftInput
				:value="project.note"
				class="page-memo"
				variant="ghost"
				placeholder="メモを入力"
				aria-label="メモ"
				:on-change="saveNote"
			/>
			<p class="note path">{{ project.path }}</p>
		</div>
	</div>
</template>

<style scoped>
.facts {
	display: flex;
	gap: 16px;
	margin-top: 16px;
	> div {
		display: grid;
		flex: 1;
		gap: 4px;
		align-content: start;
		min-width: 0;
	}
}
dl {
	display: flex;
	flex-wrap: wrap;
	gap: 6px 24px;
	font-variant-numeric: tabular-nums;
}
dt {
	font-size: 12px;
	color: var(--muted);
}
.path {
	overflow-wrap: anywhere;
}
</style>

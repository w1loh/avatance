<script setup lang="ts">
import type { ProjectSummary } from "~~/shared/types"

const { project } = defineProps<{ project: ProjectSummary }>()
defineEmits<{ open: [] }>()

const facts = computed(() =>
	[
		["アバター", project.avatars.join("、")],
		["商品", project.count === null ? "" : `${project.count}件`],
		["Unity", project.unity],
		["最終更新", project.modifiedAt ? formatDate(project.modifiedAt) : ""],
	].filter(([, value]) => value),
)
</script>

<template>
	<li :data-menu="project.id">
		<span class="mark" :class="{ favorite: project.favorite }"
			><ProjectFavorite :id="project.id" :name="project.name" :favorite="project.favorite"
		/></span>
		<button type="button" :title="project.note || undefined" @click="$emit('open')">
			<ProjectThumb :project="project" />
			<span class="name"><ProjectIcon :kind="project.kind" />{{ project.name }}</span>
			<span v-if="project.note" class="memo">{{ project.note }}</span>
			<small v-for="[label, value] in facts" :key="label" class="detail"
				><span>{{ label }}</span><span>{{ value }}</span></small
			>
			<span class="states">
				<span v-if="project.running" class="state" data-tone="ok">起動中</span>
				<span v-if="project.missing" class="state" data-tone="warn">見つかりません</span>
				<span v-else-if="project.busy" class="state">処理中</span>
				<span v-else-if="!project.scannedAt" class="state">未照合</span>
				<span v-if="project.updates" class="state" data-tone="warn">更新 {{ project.updates }}件</span>
			</span>
		</button>
	</li>
</template>

<style scoped>
li {
	contain-intrinsic-height: auto calc(160px + 148px * var(--scale, 1));
}
.memo,
.detail > :last-child {
	overflow: hidden;
	text-overflow: ellipsis;
	white-space: nowrap;
}
.cards .detail {
	display: flex;
	justify-content: space-between;
	gap: 8px;
}
.detail > :first-child {
	flex: none;
}
.detail > :last-child {
	color: var(--text);
}
.mark {
	position: absolute;
	z-index: 1;
	top: 12px;
	left: 12px;
	background: var(--bg);
	border-radius: 2px;
	opacity: 0;
	&:is(.favorite, :focus-within),
	li:hover > & {
		opacity: 1;
	}
}
</style>

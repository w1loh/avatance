<script setup lang="ts">
import type { ProjectSummary } from "~~/shared/types"

defineProps<{ project: ProjectSummary }>()
defineEmits<{ open: [] }>()
</script>

<template>
	<li :data-menu="project.id">
		<span class="mark" :class="{ favorite: project.favorite }"
			><ProjectFavorite :id="project.id" :name="project.name" :favorite="project.favorite"
		/></span>
		<button type="button" :title="project.note || undefined" @click="$emit('open')">
			<ProjectThumb :project="project" />
			<span class="name"><ProjectIcon :kind="project.kind" />{{ project.name }}</span>
			<small>{{ project.avatars.join("、") || project.unity }}</small>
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

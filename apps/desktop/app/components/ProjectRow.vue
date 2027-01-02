<script setup lang="ts">
import type { ProjectSummary } from "~~/shared/types"

defineProps<{ project: ProjectSummary }>()
const emit = defineEmits<{ open: []; remove: [] }>()
</script>

<template>
	<tr :data-menu="project.id" @click="emit('open')">
		<td><ProjectFavorite :id="project.id" :name="project.name" :favorite="project.favorite" /></td>
		<td>
			<div class="item">
				<ProjectThumb class="small" :project="project" />
				<div>
					<button type="button" class="row-name">
						<ProjectIcon :kind="project.kind" />{{ project.name }}
					</button>
					<p v-if="project.note" class="project-note">{{ project.note }}</p>
					<p class="note">{{ project.path }}</p>
				</div>
			</div>
		</td>
		<td class="date">
			{{ project.unity }}
			<p v-if="project.running" class="state" data-tone="ok">起動中</p>
			<p v-else-if="project.missing" class="problem">見つかりません</p>
		</td>
		<td class="date">{{ project.avatars.join("、") }}</td>
		<td class="date">{{ project.count === null ? "" : `${project.count}件` }}</td>
		<td class="date">
			<span v-if="project.updates" class="state" data-tone="warn">{{ project.updates }}件</span>
		</td>
		<td class="date">
			{{ project.modifiedAt ? formatDate(project.modifiedAt) : "" }}
			<p v-if="project.createdAt" class="note">作成 {{ formatDate(project.createdAt) }}</p>
		</td>
		<td class="date">
			{{ project.busy ? "処理中" : project.scannedAt ? formatDate(project.scannedAt) : "未照合" }}
		</td>
		<td>
			<UTooltip v-if="project.manual" text="手動で追加したプロジェクトを一覧から除外します。"
				><UButton
					icon="i-lucide-x"
					variant="ghost"
					class="text-muted"
					:aria-label="`${project.name} を一覧から除外`"
					@click.stop="emit('remove')"
			/></UTooltip>
		</td>
	</tr>
</template>

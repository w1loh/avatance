<script setup lang="ts">
import type { ProjectSummary } from "~~/shared/types"

const { projectId, projectVisit } = useNav()
const { attempt, toast } = useNotice()
const { ask } = useModals()
const projects = ref<ProjectSummary[] | null>(null)
const problem = ref<string | null>(null)
const query = ref("")
const adding = ref(false)
const path = ref("")
const busy = ref(false)
const shown = computed(() => {
	const words = query.value.toLowerCase().split(/\s+/).filter(Boolean)
	return (
		projects.value?.filter((p) => words.every((word) => `${p.name} ${p.path}`.toLowerCase().includes(word))) ?? []
	)
})

async function load() {
	const read = async (query: string) => {
		const result = await api<{ projects: ProjectSummary[]; error: string | null }>("GET", `/projects${query}`)
		projects.value = result.projects
		problem.value = result.error
	}
	try {
		await read("")
		await read("?running=1")
	} catch (error) {
		toast((error as Error).message, true)
	}
}
watch(projectId, (id) => id || load(), { immediate: true })

async function add() {
	busy.value = true
	const added = await attempt(() => api<{ id: string }>("POST", "/projects", { path: path.value }))
	busy.value = false
	if (!added.ok) return
	adding.value = false
	path.value = ""
	projectId.value = added.value.id
}
async function remove(project: ProjectSummary) {
	if (!(await ask(`「${project.name}」を一覧から除外します。プロジェクトのファイルは維持されます。`, "除外", false)))
		return
	await attempt(() => api("DELETE", `/projects/${project.id}`))
	await load()
}
</script>

<template>
	<ProjectPanel v-if="projectId" :id="projectId" :key="`${projectId}/${projectVisit}`" />
	<section v-else class="page">
		<PageBar>
			<header class="page-head">
				<h2>プロジェクト<small v-if="projects">{{ projects.length }}</small></h2>
				<HelpTip
					text="Unity のプロジェクトに導入済みの商品とバージョンを確認するための画面です。VCC・ALCOM に登録済みのプロジェクトと、Unity で起動中のプロジェクトを表示します。"
				/><span class="spacer" />
				<UInput
					v-model="query"
					icon="i-lucide-search"
					type="search"
					class="w-56"
					placeholder="プロジェクトを検索"
					aria-label="プロジェクトを検索"
				/>
				<UTooltip text="VCC・ALCOM に登録していないプロジェクトをこの一覧に追加します。"
					><UButton icon="i-lucide-folder-plus" @click="adding = true"
						>フォルダを指定して追加</UButton
					></UTooltip
				>
			</header>
			<p class="note">
				選択すると、プロジェクトの内容を照合します。プロジェクトの作成とパッケージの管理は VCC または ALCOM
				で行ってください。
			</p>
		</PageBar>
		<p v-if="problem" class="banner">{{ problem }}</p>
		<p v-if="projects && !shown.length" class="empty">
			{{ query ? "該当するプロジェクトはありません。" : "プロジェクトはありません。" }}
		</p>
		<table v-else-if="projects" v-columns="'projects'" class="list">
			<thead>
				<tr>
					<th data-grow>プロジェクト</th>
					<th data-width="120">Unity</th>
					<th data-width="120">登録済みの商品</th>
					<th data-width="110">前回の照合</th>
					<th data-width="44" />
				</tr>
			</thead>
			<tbody>
				<tr v-for="p in shown" :key="p.id" @click="projectId = p.id">
					<td>
						<button type="button" class="row-name"><ProjectIcon :kind="p.kind" />{{ p.name }}</button>
						<p class="note">{{ p.path }}</p>
					</td>
					<td class="date">
						{{ p.unity }}
						<p v-if="p.running" class="state" data-tone="ok">起動中</p>
						<p v-else-if="p.missing" class="problem">見つかりません</p>
					</td>
					<td class="date">{{ p.count === null ? "" : `${p.count}件` }}</td>
					<td class="date">{{ p.scannedAt ? formatDate(p.scannedAt) : "未照合" }}</td>
					<td>
						<UTooltip v-if="p.manual" text="手動で追加したプロジェクトを一覧から除外します。"
							><UButton
								icon="i-lucide-x"
								variant="ghost"
								class="text-muted"
								:aria-label="`${p.name} を一覧から除外`"
								@click.stop="remove(p)"
						/></UTooltip>
					</td>
				</tr>
			</tbody>
		</table>
		<p v-else class="empty">読込中…</p>

		<BaseModal v-if="adding" title="プロジェクトを追加" @close="adding = false">
			<form id="project-form" class="form" @submit.prevent="add">
				<FieldRow label="プロジェクトのフォルダ"
					><FolderInput
						v-model="path"
						title="プロジェクトのフォルダの選択"
						required
						autofocus
						placeholder="D:\Unity\Project"
				/></FieldRow>
				<p class="note">「Assets」と「ProjectSettings」のあるフォルダを指定してください。</p>
			</form>
			<template #footer
				><UButton @click="adding = false">キャンセル</UButton
				><UButton
					icon="i-lucide-plus"
					class="ml-auto"
					variant="solid"
					type="submit"
					form="project-form"
					:loading="busy"
					>追加</UButton
				></template
			>
		</BaseModal>
	</section>
</template>

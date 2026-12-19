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
const sort = ref(localStorage.getItem("projectSort") ?? "name")
watch(sort, (value) => localStorage.setItem("projectSort", value))
const sorts = [
	{ label: "名前順", value: "name" },
	{ label: "更新が多い順", value: "updates" },
	{ label: "照合が新しい順", value: "scanned" },
	{ label: "照合が古い順", value: "stale" },
]
const text = new Intl.Collator("ja", { numeric: true }).compare
const orders: Record<string, (a: ProjectSummary, b: ProjectSummary) => number> = {
	name: (a, b) => text(a.name, b.name),
	updates: (a, b) => (b.updates ?? -1) - (a.updates ?? -1),
	scanned: (a, b) => text(b.scannedAt ?? "", a.scannedAt ?? ""),
	stale: (a, b) => text(a.scannedAt ?? "", b.scannedAt ?? ""),
}
const shown = computed(() => {
	const words = query.value.toLowerCase().split(/\s+/).filter(Boolean)
	const order = orders[sort.value] ?? orders.name!
	return (
		projects.value
			?.filter((p) =>
				words.every((word) =>
					`${p.name} ${p.path} ${p.note} ${p.avatars.join(" ")}`.toLowerCase().includes(word),
				),
			)
			.sort((a, b) => Number(b.favorite) - Number(a.favorite) || order(a, b) || orders.name!(a, b)) ?? []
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
watch(revisionOf(["projects", "library", "indexes"]), () => projectId.value || load())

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
				<SelectField
					v-model="sort"
					:items="sorts"
					icon="i-lucide-arrow-up-down"
					variant="ghost"
					class="w-44"
					aria-label="並び順"
				/>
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
		<table v-else-if="projects" v-columns="'project-list'" class="list">
			<thead>
				<tr>
					<th data-width="44" />
					<th data-grow>プロジェクト</th>
					<th data-width="120">Unity</th>
					<th data-width="140">アバター</th>
					<th data-width="100">登録済みの商品</th>
					<th data-width="80">更新</th>
					<th data-width="110">前回の照合</th>
					<th data-width="44" />
				</tr>
			</thead>
			<tbody>
				<ProjectRow v-for="p in shown" :key="p.id" :project="p" @open="projectId = p.id" @remove="remove(p)" />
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

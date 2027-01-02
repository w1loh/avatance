<script setup lang="ts">
import type { ProjectSummary } from "~~/shared/types"

const { projectId, projectVisit } = useNav()
const { attempt } = useNotice()
const { ask } = useModals()
const query = ref("")
const adding = ref(false)
const path = ref("")
const busy = ref(false)
const updating = ref(false)
const layout = useListLayout("projectLayout", "list")
const { scale, zoom } = useItemScale()
const { projects, problem, shown, sort, sorts, kind, kinds, scanning, load, scanAll } = useProjectList(
	query,
	() => !projectId.value,
)
const { rush } = usePortraitRush()
const updateCount = computed(() => projects.value?.reduce((n, p) => n + (p.updates ?? 0), 0) ?? 0)
const UPDATES = "updates"
const tab = computed({
	get: () => (updating.value ? UPDATES : kind.value),
	set: (value) => {
		updating.value = value === UPDATES
		if (!updating.value) kind.value = value
	},
})
const tabs = computed(() => [
	...kinds.value,
	{ label: "更新が必要", value: UPDATES, icon: "i-lucide-circle-arrow-up", count: updateCount.value },
])
watch([tab, sort, layout, query], scrollMainToTop)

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
	<section v-else class="page" :style="{ '--scale': scale / 100 }" @wheel="zoom">
		<PageBar>
			<header class="page-head">
				<h2>
					Unity プロジェクト<small v-if="projects">{{
						shown.length < projects.length ? `${shown.length} / ${projects.length}` : projects.length
					}}</small>
				</h2>
				<HelpTip
					text="Unity のプロジェクトに導入済みの商品とバージョンを確認するための画面です。VCC・ALCOM に登録済みのプロジェクトと、Unity で起動中のプロジェクトを表示します。選択すると内容を照合します。プロジェクトの作成とパッケージの管理は VCC または ALCOM で行ってください。"
				/><span class="spacer" />
				<template v-if="!updating">
					<ItemScale />
					<SelectField
						v-model="sort"
						:items="sorts"
						icon="i-lucide-arrow-up-down"
						variant="ghost"
						class="w-56"
						aria-label="並び順"
					/>
					<LayoutSwitch v-model="layout" />
				</template>
				<UTooltip text="一覧のすべてのプロジェクトを順に照合し、アバターとワールドの画像も作成します。"
					><UButton
						icon="i-lucide-refresh-cw"
						:loading="scanning || !!rush"
						:disabled="scanning || !!rush"
						@click="scanAll"
						>すべて照合</UButton
					></UTooltip
				>
				<UTooltip text="VCC・ALCOM に登録していないプロジェクトをこの一覧に追加します。"
					><UButton icon="i-lucide-folder-plus" aria-label="フォルダを指定して追加" @click="adding = true"
						><span><span class="wide">フォルダを指定して</span>追加</span></UButton
					></UTooltip
				>
			</header>
			<div class="filter-bar">
				<SideScroll
					><UTabs v-model="tab" :items="tabs" :content="false" variant="link" aria-label="種類"
						><template #trailing="{ item }"><small>{{ item.count }}</small></template></UTabs
					></SideScroll
				>
				<UInput
					v-if="!updating"
					v-model="query"
					icon="i-lucide-search"
					type="search"
					class="w-56"
					placeholder="プロジェクトを検索"
					aria-label="プロジェクトを検索"
				/>
			</div>
		</PageBar>
		<div v-if="rush" class="rush" role="status">
			<p><span>{{ rush.label }}</span><span>{{ rush.percent }}%</span></p>
			<UProgress :model-value="rush.percent" aria-label="すべて照合の進み具合" />
		</div>
		<p v-if="problem" class="banner">{{ problem }}</p>
		<ProjectUpdates v-if="updating" />
		<p v-else-if="projects && !shown.length" class="empty">
			{{ projects.length ? "該当するプロジェクトはありません。" : "プロジェクトはありません。" }}
		</p>
		<ProjectMenu v-else-if="projects" v-slot="{ pick }" :projects="shown" @remove="remove">
			<ul v-if="layout === 'card'" class="cards" @contextmenu.capture="pick">
				<ProjectCard v-for="p in shown" :key="p.id" :project="p" @open="projectId = p.id" />
			</ul>
			<table v-else v-columns="'projects'" class="list" @contextmenu.capture="pick">
				<thead>
					<tr>
						<th data-width="44" />
						<th data-grow>プロジェクト</th>
						<th data-width="120">Unity</th>
						<th data-width="140">アバター</th>
						<th data-width="100">登録済みの商品</th>
						<th data-width="80">更新</th>
						<th data-width="110">最終更新</th>
						<th data-width="110">前回の照合</th>
						<th data-width="44" />
					</tr>
				</thead>
				<tbody>
					<ProjectRow
						v-for="p in shown"
						:key="p.id"
						:project="p"
						@open="projectId = p.id"
						@remove="remove(p)"
					/>
				</tbody>
			</table>
		</ProjectMenu>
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

<style scoped>
.filter-bar {
	grid-template-columns: minmax(0, 1fr) auto;
}
@media (max-width: 1020px) {
	.wide,
	.page-head :deep(.item-scale) {
		display: none;
	}
}
.rush {
	display: grid;
	gap: 6px;
	margin-block: 12px;
	font-variant-numeric: tabular-nums;
	p {
		display: flex;
		justify-content: space-between;
		gap: 12px;
	}
}
</style>

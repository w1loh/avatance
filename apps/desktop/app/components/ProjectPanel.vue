<script setup lang="ts">
import type { ProjectItem } from "~~/shared/types"
import type { ItemAction } from "./ProjectItemRow.vue"

const props = defineProps<{ id: string }>()
const { projectId, selected } = useNav()
const { installRequest } = useRequests()
const { toast } = useNotice()
const { detail, progress, follow, scan } = useProjectDetail(
	() => props.id,
	(error) => {
		toast(error.message, true)
		projectId.value = null
	},
)

const opened = ref<ProjectItem | null>(null)
const removing = ref<ProjectItem | null>(null)
const moving = ref<ProjectItem | null>(null)
const updatable = computed(() => detail.value?.items.filter(isUpdatable) ?? [])
const copyable = computed(() => !!detail.value?.items.some(isCopyable))
const blocked = computed(() => !detail.value || detail.value.project.missing)
const caring = computed(() => detail.value?.items.filter(needsCare) ?? [])

const packages = computed(
	() => detail.value?.packages.map((p) => ({ key: p.name, label: p.displayName, value: p.version })) ?? [],
)
const tab = ref("items")
const tabs = computed(() => {
	const found = detail.value
	if (!found) return []
	const counted = (value: string, label: string, icon: string, count: number) => ({
		value,
		label: `${label}（${count}）`,
		icon,
		count,
	})
	return [
		counted("items", "商品", "i-lucide-package", found.items.length),
		counted("care", "要対応", "i-lucide-circle-alert", caring.value.length),
		counted("packages", "ほかのパッケージ", "i-lucide-blocks", packages.value.length),
		counted("others", "ほかのファイル", "i-lucide-folder", found.placed.length + found.unknown.length),
		counted("mistaken", "誤判定", "i-lucide-circle-off", found.mistaken.length),
	].filter(({ value, count }) => value === "items" || count)
})
const shownTab = computed(() => (tabs.value.some(({ value }) => value === tab.value) ? tab.value : "items"))
const blank = computed(() => ({ projectId: props.id }))
const isWorld = computed(() => detail.value?.project.kind === "world")
const naming = ref(false)
const crediting = ref(false)
const inspecting = ref<string | null>(null)
const actions = useProjectActions()
const { create } = useSets()
const more = computed(() => [
	{
		...(isWorld.value
			? { label: "ワールドのプレビュー", icon: "i-lucide-globe" }
			: { label: "アバターの負荷", icon: "i-lucide-gauge" }),
		disabled: blocked.value,
		onSelect: () => {
			inspecting.value = ""
		},
	},
	{ label: "構成を複製", icon: "i-lucide-copy", disabled: !copyable.value, onSelect: copy },
	{
		label: "セットとして保存",
		icon: "i-lucide-layers",
		disabled: !copyable.value,
		onSelect: () => {
			naming.value = true
		},
	},
	actions.creditItem({ scannedAt: detail.value?.project.scannedAt ?? null }, () => {
		crediting.value = true
	}),
])
async function saveSet(name: string) {
	const items = (detail.value?.items ?? [])
		.filter(isCopyable)
		.map((i) => ({ productId: i.productId, releaseId: i.releaseIds[0]!, entries: i.entries }))
	if (await create(name, items)) naming.value = false
}

function act(item: ProjectItem, kind: ItemAction) {
	if (kind === "update") installRequest.value = updateRequest(props.id, [item])
	else if (kind === "reinstall") installRequest.value = reinstallRequest(props.id, item)
	else if (kind === "files") opened.value = item
	else if (kind === "move") moving.value = item
	else if (kind === "mistaken") actions.setMistaken(props.id, item, true)
	else removing.value = item
}
const updateAll = () => {
	installRequest.value = updateRequest(props.id, updatable.value)
}
function copy() {
	installRequest.value = copyRequest(detail.value?.items ?? [])
}

const launching = ref(false)
async function openUnity() {
	launching.value = true
	await actions.openUnity(props.id)
	launching.value = false
}
</script>

<template>
	<section class="page">
		<PageBar>
			<header class="page-head project-head">
				<UButton
					icon="i-lucide-arrow-left"
					variant="ghost"
					aria-label="プロジェクトの一覧に戻る"
					@click="
						projectId = null;
						selected = null
					"
				/>
				<h2><ProjectIcon v-if="detail" :kind="detail.project.kind" />{{ detail?.project.name }}</h2>
				<ProjectFavorite
					v-if="detail"
					:id="detail.project.id"
					:name="detail.project.name"
					:favorite="detail.project.favorite"
				/>
				<span v-if="detail?.project.running" class="state" data-tone="ok">起動中</span>
				<span class="spacer" />
				<div class="head-actions">
					<UTooltip text="プロジェクトのファイルを読み取り、導入済みの商品を再度確認します。"
						><UButton icon="i-lucide-refresh-cw" :loading="!!progress" :disabled="blocked" @click="scan"
							>再照合</UButton
						></UTooltip
					>
					<UTooltip text="Unity Hub でインストールした、プロジェクトと同じバージョンの Unity で開きます。"
						><UButton
							icon="i-lucide-square-arrow-out-up-right"
							:loading="launching"
							:disabled="blocked || detail?.project.running"
							@click="openUnity"
							>Unity で開く</UButton
						></UTooltip
					>
					<AssetsInstallButton variant="solid" :disabled="blocked" :request="blank" />
					<UDropdownMenu :items="more"
						><UButton icon="i-lucide-ellipsis" variant="ghost" aria-label="そのほかの操作"
					/></UDropdownMenu>
				</div>
			</header>
		</PageBar>
		<template v-if="detail">
			<ProjectFacts :detail="detail" :progress="progress" />
			<p v-if="detail.project.missing" class="problem">プロジェクトのフォルダが見つかりません。</p>
			<p v-if="detail.error" class="problem">{{ detail.error }}</p>
			<ProjectAvatars
				v-if="detail.avatars.length && !detail.project.missing"
				:project-id="id"
				:avatars="detail.avatars"
				@open="inspecting = $event"
			/>
			<template v-if="detail.project.scannedAt">
				<ProjectCare
					v-if="caring.length"
					:updates="updatable.length"
					:checks="caring.length - updatable.length"
					:blocked="blocked"
					:listed="shownTab === 'care'"
					@update="updateAll"
					@show="tab = 'care'"
				/>
				<SideScroll class="tabs"
					><UTabs
						:model-value="shownTab"
						:items="tabs"
						:content="false"
						variant="link"
						aria-label="表示の切り替え"
						@update:model-value="tab = String($event)"
				/></SideScroll>
				<template v-if="shownTab === 'items' || shownTab === 'care'">
					<p v-if="!detail.items.length" class="empty">登録済みの商品と一致する素材はありません。</p>
					<ProjectItems
						v-else
						:items="shownTab === 'care' ? caring : detail.items"
						:missing="detail.project.missing"
						@action="act"
					/>
					<p v-if="detail.shared && shownTab === 'items'" class="note">
						ほかに登録済みの素材と一致するファイルが{{ detail.shared }}件あります。
					</p>
				</template>
				<template v-else-if="shownTab === 'packages'">
					<p class="note lead">VCC・ALCOM で管理している、登録済みの商品以外のパッケージです。</p>
					<CountTable columns="project-packages" head="パッケージ" unit="バージョン" :rows="packages" />
				</template>
				<ProjectOthers v-else-if="shownTab === 'others'" :placed="detail.placed" :unknown="detail.unknown" />
				<ProjectMistaken v-else :project-id="id" :items="detail.mistaken" />
			</template>
			<p v-else-if="progress" class="empty">
				初回は登録済みの素材の一覧も作成します。完了まで数分かかる場合があります。
			</p>
			<ProjectItemModal
				v-if="opened"
				:project-id="id"
				:item="opened"
				:missing="detail.project.missing"
				@close="opened = null"
			/>
			<ProjectMoveModal
				v-if="moving"
				:project-id="id"
				:item="moving"
				:missing="detail.project.missing"
				@close="moving = null"
				@remove="
					removing = moving;
					moving = null
				"
			/>
			<ProjectRemoveModal
				v-if="removing"
				:project-id="id"
				:item="removing"
				@close="removing = null"
				@removed="
					removing = null;
					follow()
				"
			/>
		</template>
		<NameModal
			v-if="naming && detail"
			title="セットとして保存"
			:name="detail.project.name"
			@save="saveSet"
			@close="naming = false"
		/>
		<LazyCreditModal v-if="crediting" :project-id="id" @close="crediting = false" />
		<LazyProjectWorldModal
			v-if="inspecting !== null && detail && isWorld"
			:project-id="id"
			:name="detail.project.name"
			@chosen="follow()"
			@close="inspecting = null"
		/>
		<LazyProjectAvatarModal
			v-else-if="inspecting !== null && detail"
			:project-id="id"
			:name="detail.project.name"
			:chosen="inspecting"
			@close="inspecting = null"
		/>
	</section>
</template>

<style scoped>
.project-head {
	flex-wrap: wrap;
	row-gap: 6px;
	h2 {
		white-space: nowrap;
	}
}
.head-actions {
	display: flex;
	flex-wrap: wrap;
	justify-content: flex-end;
	gap: 6px;
	margin-left: auto;
}
.tabs {
	margin-block: 16px 8px;
	border-bottom: 1px solid var(--line);
}
.lead {
	margin-block: 8px;
}
</style>

<script setup lang="ts">
import type { ProjectItem } from "~~/shared/types"
import type { ItemAction } from "./ProjectItemRow.vue"

const props = defineProps<{ id: string }>()
const { product } = useSync()
const { projectId, selected } = useNav()
const { installRequest } = useRequests()
const { attempt, toast } = useNotice()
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
const scannedAt = computed(() =>
	detail.value?.project.scannedAt
		? `${new Date(detail.value.project.scannedAt).toLocaleString("ja-JP", { dateStyle: "medium", timeStyle: "short" })} に照合`
		: "",
)

const placed = computed(
	() => detail.value?.placed.map((p) => ({ key: p.folder, label: p.folder, value: `${p.files}件` })) ?? [],
)
const packages = computed(
	() => detail.value?.packages.map((p) => ({ key: p.name, label: p.displayName, value: p.version })) ?? [],
)
const unknown = computed(
	() => detail.value?.unknown.map((p) => ({ key: p.name, label: p.name, value: `${p.files}件` })) ?? [],
)
const blank = computed(() => ({ projectId: props.id }))
const naming = ref(false)
const crediting = ref(false)
const inspecting = ref<string | null>(null)
const actions = useProjectActions()
const { create } = useSets()
const more = computed(() => [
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
	else removing.value = item
}
const updateAll = () => {
	installRequest.value = updateRequest(props.id, updatable.value)
}
function copy() {
	installRequest.value = copyRequest(detail.value?.items ?? [])
}

const saveNote = (note: string) => attempt(() => api("PATCH", `/projects/${props.id}`, { note }))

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
				<ProjectCover v-if="detail" :project="detail.project" />
				<h2><ProjectIcon v-if="detail" :kind="detail.project.kind" />{{ detail?.project.name }}</h2>
				<ProjectFavorite
					v-if="detail"
					:id="detail.project.id"
					:name="detail.project.name"
					:favorite="detail.project.favorite"
				/>
				<small>{{ detail?.project.unity }}</small
				><span v-if="detail?.project.running" class="state" data-tone="ok">起動中</span>
				<span class="spacer" />
				<div class="head-actions">
					<UTooltip text="プロジェクトのファイルを読み取り、導入済みの商品を再度確認します。"
						><UButton icon="i-lucide-refresh-cw" :loading="!!progress" :disabled="blocked" @click="scan"
							>再照合</UButton
						></UTooltip
					>
					<UTooltip
						v-if="updatable.length"
						text="更新のある Assets の商品を、手持ちの最新のバージョンでまとめて上書きします。"
						><UButton icon="i-lucide-circle-arrow-up" :disabled="blocked" @click="updateAll"
							>すべて更新（{{ updatable.length }}）</UButton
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
					<UTooltip
						v-if="detail && detail.project.kind !== 'world'"
						text="保存済みのシーンのアバターを表示し、ポリゴン数や同期パラメーターを数えます。"
						><UButton icon="i-lucide-gauge" :disabled="blocked" @click="inspecting = ''"
							>アバターの負荷</UButton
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
			<p class="note meta">
				<span>{{ detail.project.path }}</span>
				<span role="status">{{ progress ? `${progress.label}（${progress.percent}%）` : scannedAt }}</span>
			</p>
			<DraftInput
				:value="detail.project.note"
				class="page-memo"
				variant="ghost"
				placeholder="メモを入力"
				aria-label="メモ"
				:on-change="saveNote"
			/>
			<p v-if="detail.project.missing" class="problem">プロジェクトのフォルダが見つかりません。</p>
			<p v-if="detail.error" class="problem">{{ detail.error }}</p>
			<ProjectAvatars
				v-if="detail.avatars.length && !detail.project.missing"
				:project-id="id"
				:avatars="detail.avatars"
				@open="inspecting = $event"
			/>
			<template v-if="detail.project.scannedAt">
				<p v-if="!detail.items.length" class="empty">登録済みの商品と一致する素材はありません。</p>
				<table v-else v-columns="'project-items'" class="list project-items">
					<thead>
						<tr>
							<th data-grow>商品</th>
							<th data-width="120">
								バージョン<HelpTip
									text="Avatance に登録済みのリリースとの比較結果です。販売者が照合用の情報を公開している場合は、手持ちにないバージョンも判定します。内容の一致が同数の場合は候補を併記します。"
								/>
							</th>
							<th data-width="170">
								状態<HelpTip
									text="「変更」は登録済みのファイルと内容が異なる素材の数です。Unity での編集や自動保存でも発生します。画像やモデルの内容も異なる場合は「手持ちのバージョンと不一致」と表示します。"
								/>
							</th>
							<th data-width="130">場所</th>
							<th class="size" data-width="80">容量</th>
							<th data-fixed data-width="36"><span class="sr-only">操作</span></th>
						</tr>
					</thead>
					<tbody>
						<ProjectItemRow
							v-for="item in detail.items"
							:key="`${item.place}/${item.packageId}`"
							:item="item"
							:product="product(item.productId)"
							:on="selected === item.productId"
							:missing="detail.project.missing"
							@select="selected = item.productId"
							@action="act(item, $event)"
						/>
					</tbody>
				</table>
				<p v-if="detail.shared" class="note">
					ほかに登録済みの素材と一致するファイルが{{ detail.shared }}件あります。
				</p>
				<FoldSection
					v-if="placed.length"
					:title="`個別に導入したファイル（${placed.length}）`"
					tip="「ファイル構成」から個別に導入したファイルです。「Assets/Avatance」の内部をフォルダごとに表示します。"
				>
					<CountTable columns="project-placed" head="フォルダ" :rows="placed" />
				</FoldSection>
				<FoldSection
					v-if="packages.length"
					:title="`VCC・ALCOM で管理しているほかのパッケージ（${packages.length}）`"
				>
					<CountTable columns="project-packages" head="パッケージ" unit="バージョン" :rows="packages" />
				</FoldSection>
				<FoldSection
					v-if="unknown.length"
					:title="`判別対象外のフォルダ（${unknown.length}）`"
					tip="Assets 直下のうち、登録済みの商品と一致する素材がないフォルダです。未登録の商品のほか、自作のファイルや Unity が作成したフォルダも含まれています。"
				>
					<CountTable columns="project-unknown" head="フォルダ" :rows="unknown" />
				</FoldSection>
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
		<LazyProjectAvatarModal
			v-if="inspecting !== null && detail"
			:project-id="id"
			:name="detail.project.name"
			:chosen="inspecting"
			@close="inspecting = null"
		/>
	</section>
</template>

<style scoped>
.size {
	text-align: right;
	white-space: nowrap;
}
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
.meta {
	display: flex;
	gap: 16px;
	justify-content: space-between;
	span:first-child {
		min-width: 0;
		overflow-wrap: anywhere;
	}
	[role="status"] {
		flex: none;
	}
}
</style>

<script setup lang="ts">
import type { ProjectSummary } from "~~/shared/types"

const SCANNING = "プロジェクトと起動状況を確認しています"
const { installRequest } = useRequests()
const { tryRead } = useNotice()
const request = installRequest.value!
const projects = shallowRef<ProjectSummary[]>([])
const scanning = ref(true)
const project = ref(request.projectId ?? "")
const target = computed(() => projects.value.find((p) => p.id === project.value))
const selection = useInstallSelection()
const { rows, off, installable, pairs, summary, toggle, addProduct, removeProduct, setRelease } = selection
const { duplicates, mode, plan, replace, busy, problem, counts, writes, start, install, back } = useInstallPlan(
	request,
	project,
	target,
	selection,
)
const { check, checking } = useInstallCheck(project, selection.chosen)
const projectItems = computed(() =>
	projects.value.map((p) => ({
		label: p.running ? `${p.name}（起動中）` : p.name,
		value: p.id,
		description: p.path,
		icon: projectIcon(p.kind),
	})),
)
const picks = ref(0)
const consoleShown = computed(() => busy.value === "plan" || busy.value === "install")

function pick(id: string | undefined) {
	if (!id) return
	picks.value++
	return addProduct(id)
}
function close() {
	if (!busy.value) installRequest.value = null
}

onMounted(async () => {
	for (const id of request.productIds ?? []) {
		const choice = request.releases?.[id]
		addProduct(id, choice?.releaseId ?? request.releaseId, choice?.entries ?? request.entries)
	}
	const found = await tryRead(() => api<{ projects: ProjectSummary[] }>("GET", "/projects?running=1"))
	scanning.value = false
	if (!found.ok) return
	projects.value = found.value.projects.filter((p) => !p.missing)
	const running = projects.value.filter((p) => p.running)
	if (!project.value && running.length === 1) project.value = running[0]!.id
})
onBeforeUnmount(() => {
	api("POST", "/projects/discard").catch(() => {})
})
</script>

<template>
	<BaseModal title="Assets 導入" width="max-w-160" :hold="consoleShown" @close="close">
		<div class="form">
			<template v-if="!plan">
				<p class="note">
					Unity プロジェクトの Assets に直接導入します。元のファイルを直接書き換える素材に適しています。
				</p>
				<FieldRow label="導入先"
					><USelectMenu
						:model-value="target?.id"
						class="w-full"
						:items="projectItems"
						value-key="value"
						:filter-fields="['label', 'description']"
						:loading="scanning"
						:disabled="!!busy"
						:placeholder="scanning ? SCANNING : 'プロジェクトを選択'"
						:search-input="{ placeholder: 'プロジェクトを検索' }"
						aria-label="導入先"
						:aria-busy="scanning"
						@update:model-value="project = $event ?? ''"
						><template #empty>{{
							scanning ? SCANNING : "該当するプロジェクトはありません。"
						}}</template></USelectMenu
					></FieldRow
				>
				<ul v-if="rows.length" class="files bundle">
					<InstallGroupRow
						v-for="g in rows"
						:key="g.id"
						:group="g"
						:off="off"
						:busy="!!busy"
						@toggle="(sources, value) => toggle(g, sources, value)"
						@release="setRelease(g, $event)"
						@remove="removeProduct(g.id)"
					/>
				</ul>
				<USelectMenu
					:key="picks"
					:model-value="undefined"
					class="w-full"
					:items="installable"
					:disabled="!!busy"
					value-key="value"
					:filter-fields="['label', 'description']"
					:placeholder="rows.length ? '商品を追加' : '商品を選択'"
					:search-input="{ placeholder: '商品を検索' }"
					aria-label="商品を追加"
					@update:model-value="pick"
				/>
				<FoldSection
					v-if="duplicates?.length"
					:title="`${duplicates.length}件の素材が重複しています`"
					tip="同じ素材が複数の unitypackage に含まれる場合は、下にあるものを優先します。"
					><ul class="paths">
						<li v-for="path in duplicates" :key="path">{{ path }}</li>
					</ul></FoldSection
				>
				<p v-if="pairs.length > 1" class="note">
					{{ pairs.length }}件の unitypackage をまとめて導入します。{{
						duplicates === null ? "重複を確認しています。" : ""
					}}
				</p>
				<p v-if="checking" class="note" role="status">必要なパッケージとプログラムを確認しています。</p>
				<InstallCheckNotes :check="check" />
				<p v-if="request.skipped?.length" class="note">
					{{ request.skipped.join("、") }}は含めていません。Packages の商品は VCC・ALCOM で追加してください。
				</p>
				<p v-if="request.guids" class="note">
					選択した{{ request.guids.length }}件のファイルのみを元に戻します。Unity
					を終了してから実行してください。
				</p>
				<p v-if="mode === 'open' && request.guids" class="problem">
					「{{ target?.name }}」は Unity で起動中です。Unity を終了してから再度確認してください。
				</p>
				<p v-else-if="target?.running && !request.guids && mode !== 'crowded'" class="note">
					「{{ target.name }}」は Unity で起動中です。unitypackage を送信し、Unity の画面で導入します。{{
						pairs.length > 1 ? "まとめて送信するため、Import は1回で済みます。" : ""
					}}
				</p>
				<p v-if="mode === 'crowded'" class="problem">
					「{{ target?.name }}」を含む複数のプロジェクトが起動中です。導入先を確定できないため、「{{
						target?.name
					}}」を閉じてから再度確認してください。
				</p>
			</template>
			<InstallPlanReview
				v-else
				v-model:replace="replace"
				:plan="plan"
				:counts="counts"
				:writes="writes"
				:target="target?.name ?? ''"
				:summary="summary"
			/>
			<p v-if="problem" class="problem" role="alert">{{ problem }}</p>
		</div>
		<BuildConsole
			v-if="consoleShown"
			:key="busy"
			:source="`/projects/${project}/progress`"
			:title="busy === 'plan' ? '導入内容を確認中' : '導入中'"
		/>
		<template #footer>
			<UButton v-if="plan" icon="i-lucide-arrow-left" :disabled="!!busy" @click="back">戻る</UButton>
			<UButton v-else :disabled="!!busy" @click="close">キャンセル</UButton>
			<UButton
				v-if="plan"
				class="ml-auto"
				icon="i-lucide-folder-input"
				variant="solid"
				:disabled="!!busy || !writes || !!counts.conflict"
				@click="install"
				>導入</UButton
			>
			<UButton
				v-else
				class="ml-auto"
				:icon="request.guids ? 'i-lucide-list-checks' : 'i-lucide-folder-input'"
				variant="solid"
				:loading="busy === 'send'"
				:disabled="!!busy || !target || !pairs.length || checking || !duplicates"
				@click="start"
				>{{ request.guids ? "内容を確認" : "導入" }}</UButton
			>
		</template>
	</BaseModal>
</template>

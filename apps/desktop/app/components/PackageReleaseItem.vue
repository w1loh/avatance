<script setup lang="ts">
import type { Package, Product, Release, ReleaseFile } from "~~/shared/types"
import type { Tone } from "~/types"

const props = defineProps<{ release: Release; pkg: Package; product: Product; first: boolean }>()
const emit = defineEmits<{ explore: [title: string, files: ReleaseFile[]] }>()
const { state } = useSync()
const { go } = useNav()
const { releaseRequest, sellerRequest, installRequest } = useRequests()
const { attempt, toast } = useNotice()
const { removeRelease } = useReleaseActions()
const rechecking = ref(false)
const r = computed(() => props.release)
const title = computed(() => releaseTitle(r.value))
const hasUnity = computed(
	() =>
		r.value.state === "finalized" &&
		r.value.files.some((f) => f.kind === "unity" && f.inspection.unityPackages.length),
)
const request = computed(() => releaseInstallRequest(props.product.id, r.value.id))
const status = computed((): { text: string; tone: Tone } | null => {
	if (r.value.state === "draft") return { text: "下書き", tone: "warn" }
	if (r.value.builtError) return { text: "Packages 導入不可", tone: "muted" }
	if (props.pkg.migratedTo) return { text: "移行済み", tone: "muted" }
	if (props.product.published && props.pkg.published) return { text: "Packages", tone: "ok" }
	return null
})

async function revise() {
	const result = await attempt(() => api<{ id: string }>("POST", `/releases/${r.value.id}/revise`))
	if (result.ok) releaseRequest.value = { releaseId: result.value.id }
}
async function recheck() {
	rechecking.value = true
	const result = await attempt(() => api<{ error: string | null }>("POST", `/releases/${r.value.id}/recheck`))
	rechecking.value = false
	if (result.ok)
		toast(
			result.value.error ? "判定の結果、Packages 導入不可のままです。" : "Packages 導入が可能になりました。",
			!!result.value.error,
		)
}
const license = computed(() => releaseLicense(r.value))
const explore = () => emit("explore", title.value || props.product.name, r.value.files)
const removal = computed(() => (r.value.state === "draft" ? "下書きを削除" : "ゴミ箱へ"))
const menu = computed(() => {
	if (r.value.state === "draft") return []
	const publishable = state.value!.settings.seller && !props.pkg.shared && r.value.files.length
	return [
		...(hasUnity.value && !props.first
			? [
					{
						label: "Assets 導入",
						description: "Unity プロジェクトに直接導入します。",
						icon: "i-lucide-folder-input",
						onSelect: () => {
							installRequest.value = request.value
						},
					},
				]
			: []),
		...(publishable
			? [
					{
						label: "配布インデックスに掲載",
						description: "販売者向けの機能です。自分の商品の更新情報に、このリリースを追加します。",
						icon: "i-lucide-rss",
						onSelect: () => {
							go("seller")
							sellerRequest.value = { release: r.value, name: props.product.name }
						},
					},
				]
			: []),
	]
})
</script>

<template>
	<FoldSection :open="first">
		<template #title>
			<strong>{{ title || "バージョン未入力" }}</strong
			><small v-if="release.label && release.label !== release.version">{{ release.version }}</small
			><small v-if="release.revision">改訂 {{ release.revision }}</small>
			<span class="spacer" /><span v-if="status" class="state" :data-tone="status.tone">{{ status.text }}</span
			><small>{{ formatDate(release.finalizedAt ?? release.createdAt) }}</small>
		</template>
		<div v-if="release.builtError" class="row recheck">
			<p :class="hasUnity ? 'problem' : 'note'">
				{{
					hasUnity
						? `Packages 導入不可: ${release.builtError}`
						: "unitypackage を含まないため、保管のみの素材です。"
				}}
			</p>
			<UTooltip v-if="hasUnity" text="現在の条件で、Packages 導入の可否を検査します。"
				><UButton
					size="xs"
					icon="i-lucide-refresh-cw"
					:loading="rechecking"
					:disabled="rechecking"
					@click="recheck"
					>再判定</UButton
				></UTooltip
			>
		</div>
		<ReleaseFiles :files="release.files" />
		<AssetsInstallButton v-if="first && hasUnity" block :request="request" />
		<div class="row">
			<template v-if="release.state === 'draft'">
				<UButton
					class="min-w-0 flex-1 justify-center"
					icon="i-lucide-pencil"
					variant="solid"
					@click="releaseRequest = { releaseId: release.id }"
					>編集を続ける</UButton
				>
				<UTooltip v-if="release.files.length" text="ファイル構成"
					><UButton icon="i-lucide-folder-tree" aria-label="ファイル構成" @click="explore"
				/></UTooltip>
			</template>
			<UButton
				v-else-if="release.files.length"
				class="min-w-0 flex-1 justify-center"
				icon="i-lucide-folder-tree"
				@click="explore"
				>ファイル構成</UButton
			>
			<span v-else class="spacer" />
			<LicenseButton :view="license" />
			<UTooltip v-if="release.state === 'finalized'" text="内容を修正"
				><UButton icon="i-lucide-pencil" aria-label="内容を修正" @click="revise"
			/></UTooltip>
			<UTooltip :text="removal"
				><UButton icon="i-lucide-trash-2" :aria-label="removal" @click="removeRelease(release)"
			/></UTooltip>
			<UDropdownMenu v-if="menu.length" :items="menu" :content="{ align: 'end' }" :ui="{ content: 'max-w-80' }"
				><UButton icon="i-lucide-ellipsis" :aria-label="`${title} のその他の操作`"
			/></UDropdownMenu>
		</div>
	</FoldSection>
</template>

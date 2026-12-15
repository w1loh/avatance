<script setup lang="ts">
import type { Placement } from "@avatance/shared"
import type { SellerFile, SellerVariant, SellerVersion } from "~~/shared/types"

const props = defineProps<{ variant: SellerVariant; draft: SellerVersion }>()
const { act, saveDraft } = useSeller()
const { ask } = useModals()
const rows = () => props.draft.files.map(({ sha256, url }) => ({ sha256, url }))
const setUrl = (file: SellerFile, url: string) =>
	saveDraft(props.variant, props.draft, {
		files: rows().map((f) => (f.sha256 === file.sha256 ? { ...f, url: url.trim() } : f)),
	})
const drop = (file: SellerFile) =>
	saveDraft(props.variant, props.draft, { files: rows().filter((f) => f.sha256 !== file.sha256) })
function raise(index: number) {
	const files = rows()
	files.splice(index - 1, 0, ...files.splice(index, 1))
	return saveDraft(props.variant, props.draft, { files })
}
const dep = reactive({ name: "", range: "" })
async function addDep() {
	const saved = await saveDraft(props.variant, props.draft, {
		deps: { ...props.draft.deps, [dep.name.trim()]: dep.range.trim() || "*" },
	})
	if (saved.ok) Object.assign(dep, { name: "", range: "" })
}
const dropDep = (name: string) =>
	saveDraft(props.variant, props.draft, {
		deps: Object.fromEntries(Object.entries(props.draft.deps).filter(([key]) => key !== name)),
	})
const placement = computed(() => (props.draft.unlinked ? "assets-only" : (props.draft.placement ?? "none")))
const placements = computed(() =>
	[
		{ label: "指定しない", value: "none", description: "購入者が導入の方法を選択します。" },
		{
			label: PLACEMENT_LABELS.packages,
			value: "packages",
			description: "Packages 導入を案内します。Assets 導入も可能です。",
		},
		{
			label: PLACEMENT_LABELS.assets,
			value: "assets",
			description: "Assets 導入を案内します。Packages 導入も可能です。",
		},
		{ label: PLACEMENT_LABELS["assets-only"], value: "assets-only", description: "Packages 導入を無効にします。" },
	].map((item) => ({ ...item, disabled: !!props.draft.unlinked && item.value !== "assets-only" })),
)
const setPlacement = (value: string) =>
	saveDraft(props.variant, props.draft, { placement: value === "none" ? null : (value as Placement) })
async function removeDraft() {
	if (await ask("この下書きを削除します。", "削除"))
		await act(() => api("DELETE", `/seller/versions/${props.draft.id}`))
}
</script>

<template>
	<section>
		<div class="row">
			<h3>新しいバージョン</h3>
			<span class="spacer" /><UButton
				icon="i-lucide-trash-2"
				variant="ghost"
				class="text-muted"
				aria-label="下書きを削除"
				@click="removeDraft"
			/>
		</div>
		<div>
			<span
				>ファイル<HelpTip
					text="BOOTH に登録した ZIP と同一のファイルを追加してください。上から順に展開し、内容が重複する場合は下のファイルを優先します。"
			/></span>
			<ul v-if="draft.files.length" class="seller-files">
				<li v-for="(f, i) in draft.files" :key="f.sha256">
					<div class="row">
						<span class="file-name">{{ f.name }}</span
						><UButton
							v-if="i"
							icon="i-lucide-arrow-up"
							variant="ghost"
							class="text-muted"
							:aria-label="`${f.name} を上に移動`"
							@click="raise(i)"
						/><UButton
							icon="i-lucide-x"
							variant="ghost"
							class="text-muted"
							:aria-label="`${f.name} を除外`"
							@click="drop(f)"
						/>
					</div>
					<DraftInput
						:value="f.url"
						placeholder="BOOTH のファイルの URL"
						:aria-label="`${f.name} の BOOTH の URL`"
						@change="setUrl(f, $event)"
					/>
				</li>
			</ul>
		</div>
		<SellerAdd :variant="variant" />
		<FoldSection title="BOOTH の URL の取得手順"
			><ol>
				<li>BOOTH の商品編集画面で作品ファイルの名前を右クリックしてください。</li>
				<li>「リンクのアドレスをコピー」を選択し、上の欄に貼り付けてください。</li>
			</ol></FoldSection
		>
		<FieldRow label="バージョン" :tip="SELLER_VERSION_TIP"
			><DraftInput
				:value="draft.version"
				maxlength="100"
				placeholder="1.0.0"
				@change="saveDraft(variant, draft, { version: $event.trim() })"
		/></FieldRow>
		<FieldRow label="更新内容"
			><DraftInput
				area
				:rows="3"
				:value="draft.description"
				maxlength="5000"
				@change="saveDraft(variant, draft, { description: $event })"
		/></FieldRow>
		<FoldSection
			:title="`依存パッケージ（${Object.keys(draft.deps).length}）`"
			tip="lilToon など、動作に必要なパッケージです。Packages 導入時に同時に追加されます。"
		>
			<div v-for="(range, name) in draft.deps" :key="name" class="row">
				<span class="file-name">{{ name }}</span><small>{{ range }}</small><span class="spacer" /><UButton
					icon="i-lucide-x"
					variant="ghost"
					class="text-muted"
					:aria-label="`${name} を除外`"
					@click="dropDep(name)"
				/>
			</div>
			<form class="row" @submit.prevent="addDep">
				<UInput v-model="dep.name" required placeholder="jp.lilxyzw.liltoon" aria-label="パッケージ名" /><UInput
					v-model="dep.range"
					placeholder=">=1.7.0"
					aria-label="バージョンの範囲"
					class="w-24 flex-none"
				/><UButton icon="i-lucide-plus" type="submit" aria-label="依存パッケージを追加" />
			</form>
		</FoldSection>
		<div class="placement">
			<URadioGroup
				:model-value="placement"
				:items="placements"
				legend="Unity での配置先"
				:ui="{ label: 'font-normal' }"
				@update:model-value="setPlacement"
			/>
			<p class="note">購入者への推奨です。元のファイルを直接書き換える前提の素材は Assets を選択してください。</p>
		</div>
		<p v-if="draft.checking" class="note">ファイルを検査中です。</p>
		<div v-else-if="draft.unlinked" class="unmet" role="status">
			<p>Packages 導入不可</p>
			<p class="note">{{ draft.unlinked }}</p>
			<p class="note">
				書き出しは可能です。更新の通知とファイルの取得に対応し、購入者は Avatance の「Assets 導入」で Unity
				プロジェクトに直接導入します。unitypackage を含まない場合は、取得と保管のみが対象です。
			</p>
		</div>
		<ul v-if="!draft.checking && variant.state !== 'draft' && draft.problems.length" class="problem" role="status">
			<li v-for="p in draft.problems" :key="p">{{ p }}</li>
		</ul>
	</section>
</template>

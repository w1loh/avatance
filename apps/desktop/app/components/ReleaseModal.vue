<script setup lang="ts">
import type { Product, Release } from "~~/shared/types"

const { state, manual, avatarNames, tagNames, product, refresh } = useSync()
const { selected, view, go } = useNav()
const { releaseRequest, sellerRequest } = useRequests()
const { toast, attempt, tryRead } = useNotice()
const { takeCards, upload } = useIntake()
const {
	form,
	booth,
	tagSource,
	anyFilled,
	ready,
	packages,
	versionTouched,
	vpm,
	newer,
	versionError,
	sourceOf,
	addFile,
	open,
	save,
} = useReleaseForm()
const { folders, kinds, takesAvatars, isAvatar } = useProductOptions()
const busy = ref(false)
const problem = ref("")
const unbuildable = ref(false)
const fresh = new Set<string>()
const shared = ref<FinalizeResult["shared"] | null>(null)
const forSeller = ref(false)
const finished = ref("")
const building = ref("")

const preview = computed(() => (form.productId ? product(form.productId) : booth.value))
const thumbnail = computed(
	() => form.image ?? (preview.value?.thumbnail ? `/api/thumbnails/${preview.value.thumbnail}` : null),
)
async function chooseImage(file: File) {
	const image = await tryRead(() => readImage(file))
	if (image.ok) form.image = image.value
}
const creating = computed(() => !form.productId || (busy.value && !!form.name))
const hints = computed(() => tagHints(tagSource.value, form.tags))
const unused = computed(() => state.value!.inbox.filter((f) => !form.files.some((row) => row.hash === f.hash)))
const picks = computed(() => unused.value.map((f) => ({ label: f.name, onSelect: () => addFile(f.hash) })))
const storeOnly = computed(() => isStoreOnly(form.files))
const scripts = computed(() =>
	form.files
		.filter(
			(f) =>
				f.kind === "unity" &&
				!f.inspection.vpm &&
				f.inspection.unityPackages.some((p) => p.hasScripts && f.entries.includes(p.path)),
		)
		.map((f) => f.name),
)

watch(
	releaseRequest,
	async (request, old) => {
		if (!request) return
		request.fresh?.forEach((hash) => fresh.add(hash))
		try {
			if (!old) await open(request)
			request.hashes?.forEach(addFile)
		} catch (error) {
			problem.value = (error as Error).message
		}
		ready.value = true
	},
	{ immediate: true },
)

async function choose(files: File[]) {
	const { all, fresh: added } = await upload(await takeCards(files))
	added.forEach((hash) => fresh.add(hash))
	all.forEach((f) => addFile(f.hash))
}
async function run(work: (id: string) => Promise<void>) {
	busy.value = true
	problem.value = ""
	unbuildable.value = false
	try {
		await work(await save())
	} catch (error) {
		problem.value = (error as Error).message
		unbuildable.value = isUnbuildable(error)
		if (building.value) await refresh().catch(() => {})
	}
	building.value = ""
	busy.value = false
}
const draft = () =>
	run(async () => {
		await refresh()
		toast("下書きを保存しました。")
		releaseRequest.value = null
	})
const finalize = (allowUnbuilt = storeOnly.value) =>
	run(async (id) => {
		building.value = id
		const result = await api<FinalizeResult>("POST", `/releases/${id}/finalize`, { allowUnbuilt })
		building.value = ""
		await refresh()
		toast(result.warnings[0] ?? "確定しました。")
		finished.value = id
		if (result.shared.length) shared.value = result.shared
		else await done()
	})
async function share(hash: string) {
	busy.value = true
	const separated = await attempt(() => api("POST", `/files/${hash}/share`), "共有パッケージに分離しました。")
	if (separated.ok) shared.value = shared.value!.filter((s) => s.hash !== hash)
	busy.value = false
	if (!shared.value!.length) await done()
}
async function done() {
	if (forSeller.value) {
		const { release, product } = await api<{ release: Release; product: Product }>(
			"GET",
			`/releases/${finished.value}`,
		)
		go("seller")
		sellerRequest.value = { release, name: product.name }
	} else if (view.value !== "inbox") selected.value = form.productId
	releaseRequest.value = null
}
async function cancel(discard: boolean) {
	if (busy.value) return
	if (finished.value) return done()
	if (!releaseRequest.value!.releaseId) {
		const hashes = [...fresh].filter((hash) => state.value!.inbox.some((f) => f.hash === hash))
		if (hashes.length && !discard) toast("追加したファイルは未整理に保存しました。")
		else if (hashes.length) await attempt(() => Promise.all(hashes.map((hash) => api("DELETE", `/files/${hash}`))))
	}
	releaseRequest.value = null
}
</script>

<template>
	<BaseModal
		:title="shared ? '同一ファイルを使用するパッケージがあります' : 'リリースを作成'"
		:width="shared ? 'max-w-200' : 'max-w-280'"
		:hold="!!building"
		@close="cancel(false)"
	>
		<template v-if="shared">
			<p>
				共有パッケージへの分離により VCC・ALCOM で両方を導入した際の GUID
				の衝突を防止します。元のリリースはバージョンの末尾を上げて再作成します。
			</p>
			<div v-for="s in shared" :key="s.hash" class="row">
				<div>
					<strong>{{ s.name }}</strong>
					<p class="note">ほかの使用パッケージ: {{ s.packages.join("、") }}</p>
				</div>
				<span class="spacer" /><UButton
					icon="i-lucide-share-2"
					variant="solid"
					:disabled="busy"
					@click="share(s.hash)"
					>共有にする</UButton
				>
			</div>
		</template>

		<form v-else-if="ready" id="release-form" class="form release-form" @submit.prevent="finalize()">
			<fieldset :disabled="busy" class="pane">
				<legend>商品</legend>
				<FieldRow
					label="商品"
					tip="ショップで販売されている単位です。登録済みの商品を選択するか、「新規登録」で情報を入力してください。"
					><ProductSelect v-model="form.productId" :products="manual" aria-label="商品"
				/></FieldRow>
				<div class="product-head">
					<ThumbPicker
						:src="thumbnail"
						:blur="isBlurred(form)"
						:icon="categoryIcon(form.categoryId)"
						:title="thumbnail ? 'クリックで画像を変更' : 'クリックして画像を選択'"
						@choose="chooseImage"
					/>
					<div v-if="creating" class="product-fields">
						<FieldRow label="商品名" :source="sourceOf('name')"
							><UInput v-model="form.name" required maxlength="300"
						/></FieldRow>
						<FieldRow label="ショップ" :source="sourceOf('shop')"
							><UInput v-model="form.shop" maxlength="200"
						/></FieldRow>
					</div>
					<div v-else class="product-fields">
						<strong>{{ product(form.productId)?.name }}</strong>
						<p class="note">{{ product(form.productId)?.shop }}</p>
					</div>
				</div>
				<div class="columns halves">
					<FieldRow label="種類" :tip="CATEGORY_TIP" :source="sourceOf('categoryId')"
						><SelectField v-model="form.categoryId" :items="kinds"
					/></FieldRow>
					<FieldRow label="フォルダ" :tip="FOLDER_TIP"
						><SelectField v-model="form.folderId" :items="folders"
					/></FieldRow>
				</div>
				<FieldRow
					v-if="isAvatar(form.categoryId)"
					label="アバター名"
					:tip="AVATAR_NAME_TIP"
					:source="sourceOf('ownAvatars')"
					><TagInput
						v-model="form.ownAvatars"
						label="アバター名"
						placeholder="名前を入力して Enter"
						:suggestions="avatarNames"
				/></FieldRow>
				<FieldRow label="タグ" :tip="TAG_TIP"
					><TagInput
						v-model="form.tags"
						label="タグ"
						placeholder="入力して Enter"
						:suggestions="tagNames" /><HintButtons
						v-if="hints.length"
						:items="hints"
						all
						@add="form.tags.push(...$event)"
				/></FieldRow>
				<FieldRow
					v-if="creating"
					label="商品ページ"
					tip="購入先のページの URL です。更新の確認時に使用します。空欄でも登録可能です。"
					:source="sourceOf('url')"
					><UInput v-model="form.url" type="url" placeholder="https://"
				/></FieldRow>
				<FieldRow label="メモ" :tip="NOTE_TIP"
					><UTextarea v-model="form.note" autoresize :rows="1" maxlength="20000" placeholder="メモを入力"
				/></FieldRow>
				<div class="row">
					<CheckField v-model="form.adult" label="R-18 の商品" :tip="ADULT_TIP" /><SourceBadge
						v-if="sourceOf('adult')"
						:source="sourceOf('adult')!"
					/>
				</div>
				<p v-if="anyFilled" class="note legend-note">
					<span class="source-dot" aria-hidden="true" />は自動で入力した項目です。
				</p>
			</fieldset>

			<div class="pane">
				<fieldset :disabled="busy">
					<legend>リリース</legend>
					<FieldRow
						label="パッケージ"
						tip="VCC・ALCOM に表示される単位です。「しなの用」「桔梗用」のように内容が分かれる商品はパッケージを分割してください。分割が不要な場合は「本体」のままで問題ありません。"
						:source="sourceOf('packageName')"
						><UInput v-model="form.packageName" list="package-names" maxlength="200" required /><datalist
							id="package-names"
						>
							<option
								v-for="p in packages.filter((p) => !p.shared)"
								:key="p.id"
								:value="p.name"
							/></datalist
					></FieldRow>
					<div class="version-pair">
						<FieldRow
							label="元のバージョン表記"
							tip="販売ページやファイル名に記載された表記です。一覧に表示します。入力すると、Packages 導入用のバージョンを自動で補完します。"
							:source="sourceOf('label')"
							><UInput v-model="form.label" maxlength="100" placeholder="2.0、202512 など"
						/></FieldRow>
						<UIcon name="i-lucide-arrow-right" class="arrow" />
						<FieldRow label="Packages 導入用のバージョン" :tip="VERSION_TIP" :source="sourceOf('version')"
							><UInput
								v-model="form.version"
								:readonly="!!vpm"
								maxlength="100"
								placeholder="2.0.0"
								aria-describedby="version-note"
								@input="versionTouched = true"
						/></FieldRow>
					</div>
					<p id="version-note" class="note" :class="{ problem: form.version && versionError }">
						<template v-if="vpm">ZIP 内の package.json に記載されたバージョンを使用します。</template>
						<template v-else-if="versionError">{{ versionError }}</template>
						<template v-else-if="newer"
							>より新しい {{ newer.version }} が存在します。旧バージョンとして登録します。</template
						>
						<template v-else-if="!form.label && !versionTouched"
							>バージョンの表記がないため、最初のバージョンとして
							{{ form.version }} を設定しました。</template
						>
						<template v-else>VCC・ALCOM には {{ form.version }} と表示されます。</template>
					</p>
					<FieldRow
						v-if="takesAvatars(form.categoryId)"
						label="対応アバター"
						:tip="AVATAR_TIP"
						:source="sourceOf('avatars')"
						><TagInput
							v-model="form.avatars"
							label="対応アバター"
							placeholder="名前を入力して Enter"
							:suggestions="avatarNames"
					/></FieldRow>
				</fieldset>

				<fieldset :disabled="busy">
					<legend>
						対象ファイル<HelpTip
							text="このバージョンを構成するファイルです。本体とテクスチャ（Materials）のように複数ある場合はすべて追加してください。Packages 導入では1つにまとめて導入します。「Unity に導入」はプロジェクトに追加するファイル、「保管のみ」は PSD など保存だけを行うファイルです。"
						/>
					</legend>
					<div class="dropzone">
						<ReleaseTargets v-model="form.files" />
						<div class="row">
							<UIcon name="i-lucide-file-down" class="drop-icon" /><span class="note"
								>ファイルをここにドロップ、または</span
							>
							<UDropdownMenu :items="picks" :ui="{ content: 'max-h-80 max-w-120' }"
								><UButton
									icon="i-lucide-inbox"
									trailing-icon="i-lucide-chevron-down"
									:disabled="!unused.length"
									>未整理から追加（{{ unused.length }}）</UButton
								></UDropdownMenu
							>
							<FileButton @choose="choose" />
						</div>
					</div>
					<p v-if="vpm" class="note">
						VPM 形式の ZIP（{{ vpm.name }}）です。Unity 上で動作するプログラムを含む場合があります。
					</p>
					<p v-if="scripts.length" class="note">
						プログラムを含む素材です（{{ scripts.join("、") }}）。Packages 導入の可否は確定時に検査します。
					</p>
				</fieldset>

				<FoldSection
					:title="`依存パッケージ（${form.deps.length}）`"
					tip="lilToon など、この素材の動作に必要なパッケージです。Packages 導入時に同時に追加されます。不明な場合は空欄で問題ありません。"
				>
					<div v-for="(d, i) in form.deps" :key="i" class="row">
						<UInput v-model="d.name" placeholder="jp.lilxyzw.liltoon" aria-label="パッケージ名" /><UInput
							v-model="d.range"
							placeholder=">=1.7.0"
							aria-label="バージョンの範囲"
							class="w-28 flex-none"
						/>
						<UButton
							icon="i-lucide-x"
							variant="ghost"
							class="text-muted"
							aria-label="除外"
							@click="form.deps.splice(i, 1)"
						/>
					</div>
					<UButton icon="i-lucide-plus" @click="form.deps.push({ name: '', range: '' })">追加</UButton>
				</FoldSection>
				<CheckField
					v-if="state!.settings.seller"
					v-model="forSeller"
					label="自分の商品として、確定後に配布インデックスへ掲載する"
					tip="販売者向けの機能です。購入した素材では使用しません。"
				/>
			</div>
			<p v-if="problem" class="banner error" role="alert">{{ problem }}</p>
		</form>
		<p v-else class="empty">読込中…</p>
		<BuildConsole
			v-if="building"
			:source="`/releases/${building}/progress`"
			:title="form.name || form.files[0]?.name || form.packageName"
		/>

		<template #footer>
			<UButton v-if="shared" class="ml-auto" :disabled="busy" @click="done">分離せずに終了</UButton>
			<template v-else>
				<UTooltip
					text="入力内容を破棄します。この画面に追加したファイルもアプリから削除します。元のファイルは維持されます。"
					><UButton :disabled="busy" @click="cancel(true)">破棄</UButton></UTooltip
				>
				<span class="spacer" />
				<UTooltip text="入力途中の状態を保存します。商品の詳細から再開可能です。VCC・ALCOM には表示されません。"
					><UButton icon="i-lucide-save" :disabled="busy || (!form.productId && !form.name)" @click="draft"
						>下書き保存</UButton
					></UTooltip
				>
				<UButton
					v-if="unbuildable"
					icon="i-lucide-archive"
					variant="solid"
					:disabled="busy"
					@click="finalize(true)"
					>Packages 導入なしで確定</UButton
				>
				<UTooltip
					v-else
					text="リリースとして登録します。「Packages 導入」が有効な商品は VCC・ALCOM にも表示されます。"
					><UButton
						icon="i-lucide-check"
						variant="solid"
						type="submit"
						form="release-form"
						:loading="busy"
						:disabled="busy || !!versionError || (!form.files.length && !form.deps.length)"
						>確定</UButton
					></UTooltip
				>
			</template>
		</template>
	</BaseModal>
</template>

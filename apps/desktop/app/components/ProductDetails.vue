<script setup lang="ts">
import { avatarDetector } from "@avatance/shared"
import { AVATAR_CATEGORY } from "~~/shared/types"
import type { ProductDetail } from "~/types"

const props = defineProps<{ detail: ProductDetail; avatars: string[]; unlinked: boolean }>()
const packageId = defineModel<string>("packageId", { required: true })
const { state, avatarNames, tagNames } = useSync()
const { selected, panelTab } = useNav()
const { attempt } = useNotice()
const { organize } = useProductActions()
const { ask } = useModals()
const choosing = ref(false)
const id = computed(() => props.detail.product.id)
const pkg = computed(() => props.detail.packages.find((p) => p.id === packageId.value))
const hints = computed(() =>
	tagHints(props.detail.product.sourceTags, props.detail.product.tags).filter((t) => !avatarHints.value.includes(t)),
)
const avatarHints = computed(() => {
	const { product, packages } = props.detail
	if (product.categoryId === AVATAR_CATEGORY) return []
	const set = new Set(packages.flatMap((p) => p.avatars))
	return detect.value([product.name, ...product.sourceTags]).filter((a) => !set.has(a))
})
const detect = computed(() => avatarDetector(state.value!.avatars))
const linked = computed(() => state.value!.avatars.filter((a) => a.productId === id.value).map((a) => a.name))

const { folders, kinds } = useProductOptions()

const patch = (change: Record<string, unknown>) => attempt(() => api("PATCH", `/products/${id.value}`, change))
const patchPackage = (id: string, change: Record<string, unknown>) =>
	attempt(() => api("PATCH", `/packages/${id}`, change))

const setImage = (file: File) =>
	attempt(async () => api("POST", `/products/${id.value}/thumbnail`, { image: await readImage(file) }))
async function linkAvatars(names: string[]) {
	const added = names.filter((n) => !linked.value.includes(n))
	const dropped = linked.value.filter((n) => !names.includes(n))
	await attempt(async () => {
		for (const name of added) await api("POST", "/avatar-links", { name, productId: id.value })
		for (const name of dropped) await api("POST", "/avatar-links", { name, productId: null })
	})
}
async function separate() {
	if (!(await ask("移行を解除し、移行元の商品を一覧に戻します。引き継いだ情報は残ります。", "解除"))) return
	await attempt(() => api("POST", `/products/${id.value}/source`, { sourceId: null }), "移行を解除しました。")
}
</script>

<template>
	<label class="thumb large" :class="{ none: !detail.product.thumbnail, blur: isBlurred(detail.product) }">
		<img v-if="detail.product.thumbnail" :src="`/api/thumbnails/${detail.product.thumbnail}`" alt="" /><span v-else
			>画像を選択</span
		>
		<ImageInput @choose="setImage" />
	</label>
	<div class="props">
		<FieldRow inline label="ショップ" tip="販売元の名前です。検索と並べ替えに使用します。"
			><DraftInput
				variant="ghost"
				:value="detail.product.shop"
				maxlength="200"
				placeholder="未設定"
				@change="patch({ shop: $event })"
		/></FieldRow>
		<FieldRow inline label="商品ページ" tip="購入先のページの URL です。「開く」でブラウザに表示します。"
			><div class="row">
				<DraftInput
					variant="ghost"
					:value="detail.product.url"
					type="url"
					placeholder="https://"
					@change="patch({ url: $event })"
				/><UButton
					v-if="detail.product.url"
					icon="i-lucide-external-link"
					@click="attempt(() => api('POST', `/products/${id}/open`))"
					>開く</UButton
				>
			</div></FieldRow
		>
		<FieldRow inline label="フォルダ" :tip="FOLDER_TIP"
			><SelectField
				variant="ghost"
				:items="folders"
				:model-value="detail.product.folderId"
				@update:model-value="patch({ folderId: $event })"
		/></FieldRow>
		<FieldRow inline label="種類" :tip="CATEGORY_TIP"
			><SelectField
				variant="ghost"
				:items="kinds"
				:model-value="detail.product.categoryId"
				@update:model-value="patch({ categoryId: $event })"
		/></FieldRow>
		<FieldRow inline label="タグ" :tip="TAG_TIP"
			><TagInput
				variant="ghost"
				:model-value="detail.product.tags"
				label="タグ"
				:suggestions="tagNames"
				@update:model-value="patch({ tags: $event })"
		/></FieldRow>
		<FieldRow v-if="hints.length" inline label="BOOTH のタグ" :tip="BOOTH_TAG_TIP"
			><HintButtons :items="hints" @add="patch({ tags: [...detail.product.tags, ...$event] })"
		/></FieldRow>
		<FieldRow
			inline
			label="アバター名"
			tip="この商品自体がアバターの場合に、その名前を入力してください。入力した名前は衣装などの「対応アバター」の候補に追加されます。"
			><TagInput
				variant="ghost"
				:model-value="linked"
				label="アバター名"
				placeholder="アバターの商品のみ"
				:suggestions="avatarNames"
				@update:model-value="linkAvatars"
		/></FieldRow>
		<FieldRow
			v-if="detail.product.kind === 'manual' && !detail.packages.length"
			inline
			label="対応アバター"
			:tip="AVATAR_TIP"
			><TagInput
				variant="ghost"
				:model-value="[]"
				label="対応アバター"
				:suggestions="avatarNames"
				@update:model-value="organize([id], { addAvatars: $event }, '対応アバターを追加しました。')"
		/></FieldRow>
		<template v-if="detail.index">
			<FieldRow inline label="対応アバター" :tip="AVATAR_INDEX_TIP"
				><TagInput
					variant="ghost"
					:model-value="avatars"
					label="対応アバター"
					:suggestions="avatarNames"
					@update:model-value="patch({ avatars: $event })"
			/></FieldRow>
			<FieldRow
				inline
				label="移行元"
				tip="この商品の登録前に手動で管理していた商品です。移行元は一覧から除外し、導入済みのプロジェクトでの復元用にファイルを保管しています。"
			>
				<div v-if="detail.source" class="row">
					<p class="note fact">
						{{ [detail.source.name, detail.source.packageName].filter(Boolean).join(" / ") }}
					</p>
					<span class="spacer" /><UButton
						v-if="detail.source.vpmName !== detail.index.packageId"
						variant="ghost"
						@click="separate"
						>解除</UButton
					>
				</div>
				<UButton v-else variant="ghost" class="text-muted" @click="choosing = true"
					>手動管理の商品を選択</UButton
				>
			</FieldRow>
			<FieldRow inline label="公開先" tip="販売者が更新情報を公開している URL です。"
				><p class="note fact">{{ detail.index.url }}</p></FieldRow
			>
			<FieldRow
				inline
				label="署名鍵"
				tip="販売者の公開鍵の短縮表示です。販売者が公表している値と一致するか、確認可能です。"
				><p class="note fact">{{ detail.index.fingerprint }}</p></FieldRow
			>
		</template>
		<FieldRow inline label="メモ" :tip="NOTE_TIP"
			><DraftInput
				area
				autoresize
				:rows="1"
				variant="ghost"
				:value="detail.product.note"
				placeholder="メモを入力"
				@change="patch({ note: $event })"
		/></FieldRow>
		<div class="checks">
			<CheckField
				:model-value="detail.product.adult"
				label="R-18 の商品"
				:tip="ADULT_TIP"
				@update:model-value="patch({ adult: $event })"
			/>
			<CheckField
				:model-value="detail.product.published"
				label="Packages 導入"
				tip="VCC・ALCOM に VPM で連携します。追加した素材はプロジェクトの Packages に入ります。対象は確定済みのリリースのみで、外部への公開はありません。"
				@update:model-value="patch({ published: $event })"
			/>
			<p v-if="unlinked" class="note">
				Packages 導入不可のリリースがあります。<UButton
					variant="link"
					class="text-muted underline"
					@click="panelTab = 'versions'"
					>理由を表示</UButton
				>
			</p>
		</div>
	</div>
	<section v-if="pkg">
		<PackageSelect v-model="packageId" :packages="detail.packages" />
		<div v-if="pkg.migratedTo" class="row">
			<p class="note">配布インデックスの商品へ移行済みです。</p>
			<span class="spacer" /><UButton icon="i-lucide-arrow-right" @click="selected = pkg.migratedTo"
				>移行先を表示</UButton
			>
		</div>
		<div v-else :key="pkg.id" class="props">
			<FieldRow
				inline
				label="パッケージ名"
				tip="VCC・ALCOM での表示に使用する名前です。1つの商品に複数のパッケージがある場合に区別します。"
				><DraftInput
					variant="ghost"
					:value="pkg.name"
					aria-label="パッケージ名"
					maxlength="200"
					@change="patchPackage(pkg.id, { name: $event })"
			/></FieldRow>
			<template v-if="!pkg.shared">
				<FieldRow inline label="対応アバター" :tip="AVATAR_TIP"
					><TagInput
						variant="ghost"
						:model-value="pkg.avatars"
						label="対応アバター"
						:suggestions="avatarNames"
						@update:model-value="patchPackage(pkg.id, { avatars: $event })"
				/></FieldRow>
				<FieldRow
					v-if="avatarHints.length"
					inline
					label="候補"
					tip="商品名と BOOTH のタグから検出したアバターです。クリックすると追加します。"
					><HintButtons
						:items="avatarHints"
						all
						@add="patchPackage(pkg.id, { avatars: [...pkg.avatars, ...$event] })"
				/></FieldRow>
				<div v-if="detail.packages.length > 1 || !pkg.published" class="checks">
					<CheckField
						:model-value="pkg.published"
						label="VCC・ALCOM に表示"
						tip="このパッケージを VCC・ALCOM に表示するかどうかです。商品全体の「Packages 導入」も有効な場合に表示されます。"
						@update:model-value="patchPackage(pkg.id, { published: $event })"
					/>
				</div>
			</template>
		</div>
		<p v-if="pkg.shared" class="note">
			共有<HelpTip
				text="複数のパッケージが使用する共通ファイルです。必要とするパッケージの導入時に自動で追加されます。"
			/>
		</p>
	</section>
	<SourceModal v-if="choosing" :id="id" :name="detail.product.name" @close="choosing = false" />
</template>

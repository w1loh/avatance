<script setup lang="ts">
const props = defineProps<{ busy: boolean }>()
const { manual, avatarNames, tagNames, product } = useSync()
const { tryRead } = useNotice()
const { form, created, booth, tagSource, anyFilled, sourceOf } = injectReleaseForm()
const { folders, kinds } = useProductOptions()

const selected = computed(() => product(form.productId))
const creating = computed(() => !form.productId || (props.busy && created.value))
const thumbnail = computed(() => form.image ?? thumbUrl((selected.value ?? booth.value)?.thumbnail))
const hints = computed(() => tagHints(tagSource.value, form.tags))
const adultSource = computed(() => sourceOf("adult"))

async function chooseImage(file: File) {
	const image = await tryRead(() => toThumbnail(file))
	if (image.ok) form.image = image.value
}
</script>

<template>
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
				<strong>{{ selected?.name }}</strong>
				<p class="note">{{ selected?.shop }}</p>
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
			v-if="isAvatar(form.categoryId) || form.ownAvatars.length"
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
				v-if="adultSource"
				:source="adultSource"
			/>
		</div>
		<p v-if="anyFilled" class="note legend-note">
			<span class="source-dot" aria-hidden="true" /><span class="sr-only">青い点</span
			>は自動で入力した項目です。
		</p>
	</fieldset>
</template>

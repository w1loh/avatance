<script setup lang="ts">
import type { SellerItem } from "~~/shared/types"

const props = defineProps<{ item?: SellerItem }>()
const emit = defineEmits<{ close: [] }>()
const { avatarNames } = useSync()
const { data, variantId, itemKeys, addVariant } = useSeller()
const product = reactive({
	name: "",
	slug: "",
	keyId: null as string | null,
	category: "",
	tags: [] as string[],
	adult: false,
	thumbnail: null as string | null,
})
const form = reactive({ variant: props.item ? "" : "通常版", slug: "", packageId: "", avatars: [] as string[] })
const busy = ref(false)
const avatars = computed(() => takesAvatarsNamed(props.item?.category ?? product.category))
const packageId = computed(
	() =>
		form.packageId ||
		[data.value?.profile?.prefix, props.item?.slug ?? (product.slug || "（自動）"), form.slug || "（自動）"].join(
			".",
		),
)

async function save() {
	busy.value = true
	const result = await addVariant(props.item?.id ?? { ...product, slug: product.slug || undefined }, {
		name: form.variant,
		slug: form.slug || undefined,
		packageId: form.packageId || undefined,
		avatars: avatars.value ? form.avatars : [],
	})
	busy.value = false
	if (!result.ok) return
	variantId.value = result.value.id
	emit("close")
}
</script>

<template>
	<BaseModal :title="item ? `「${item.name}」にバリエーションを追加` : '商品を追加'" @close="emit('close')">
		<form id="seller-create" class="form" @submit.prevent="save">
			<fieldset v-if="!item">
				<legend>商品</legend>
				<FieldRow label="画像"
					><SellerImage :src="product.thumbnail" @change="product.thumbnail = $event"
				/></FieldRow>
				<div class="columns">
					<FieldRow label="商品名" tip="BOOTH の商品名と同じ名前を推奨します。購入者の一覧に表示されます。"
						><UInput v-model="product.name" required maxlength="200" autofocus
					/></FieldRow>
					<FieldRow label="英語表記（任意）" :tip="SLUG_CREATE_TIP"
						><UInput v-model="product.slug" maxlength="60" placeholder="winter-outfit"
					/></FieldRow>
				</div>
				<SellerItemFields v-model="product" />
			</fieldset>
			<fieldset>
				<legend v-if="!item">バリエーション</legend>
				<div class="columns">
					<FieldRow
						label="バリエーション名"
						tip="BOOTH のバリエーションと同じ単位で登録してください。バリエーションが1つの場合は「通常版」のままで問題ありません。"
						><UInput v-model="form.variant" required maxlength="200" :autofocus="!!item"
					/></FieldRow>
					<FieldRow label="英語表記（任意）" :tip="SLUG_CREATE_TIP"
						><UInput v-model="form.slug" maxlength="60" placeholder="standard"
					/></FieldRow>
				</div>
				<FieldRow v-if="avatars" label="対応アバター" :tip="AVATAR_SELLER_TIP"
					><TagInput v-model="form.avatars" label="対応アバター" :suggestions="avatarNames"
				/></FieldRow>
				<p class="note wrap-anywhere">パッケージ ID: {{ packageId }}</p>
			</fieldset>
			<FoldSection title="詳細設定">
				<div class="form justify-self-stretch">
					<FieldRow
						label="パッケージ ID"
						tip="購入者の環境で商品を識別する名前です。VPM 形式の ZIP を配布中の場合は、package.json の name と同じ値を入力してください。"
						><UInput v-model="form.packageId" maxlength="214" placeholder="空欄の場合は自動で設定"
					/></FieldRow>
					<FieldRow
						v-if="!item"
						label="署名鍵"
						tip="共同制作の商品など、ほかの商品と鍵を分ける場合に変更してください。"
						><SelectField v-model="product.keyId" :items="itemKeys"
					/></FieldRow>
				</div>
			</FoldSection>
		</form>
		<template #footer
			><UButton class="ml-auto" @click="emit('close')">キャンセル</UButton
			><UButton icon="i-lucide-plus" variant="solid" type="submit" form="seller-create" :disabled="busy"
				>追加</UButton
			></template
		>
	</BaseModal>
</template>

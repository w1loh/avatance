<script setup lang="ts">
import type { SellerItem } from "~~/shared/types"

const props = defineProps<{ item: SellerItem }>()
const emit = defineEmits<{ close: [] }>()
const { act, itemKeys } = useSeller()
const { ask } = useModals()
const form = reactive({
	name: props.item.name,
	slug: props.item.slug,
	keyId: props.item.keyId,
	category: props.item.category,
	tags: props.item.tags,
	adult: props.item.adult,
})

async function save() {
	const open = props.item.variants.filter((v) => v.exportedAt)
	const moved = open.length && form.slug !== props.item.slug && open.some((v) => !v.customUrl)
	const rekeyed = open.length && form.keyId !== props.item.keyId && open.some((v) => !v.keyId)
	if (
		(moved || rekeyed) &&
		!(await ask(
			`公開済みの${open.length}件のバリエーションで、${[moved ? "公開 URL" : "", rekeyed ? "署名鍵" : ""].filter(Boolean).join("と")}を変更します。書き出し後に BOOTH の .avatance の差し替えが必要です。${rekeyed ? "既存の購入者は新しい .avatance の登録まで更新を受信できません。" : ""}`,
			"変更",
			false,
		))
	)
		return
	if ((await act(() => api("PATCH", `/seller/items/${props.item.id}`, form), "保存しました。")).ok) emit("close")
}
</script>

<template>
	<BaseModal title="商品の設定" @close="emit('close')">
		<form id="seller-item" class="form" @submit.prevent="save">
			<FieldRow label="商品名"><UInput v-model="form.name" required maxlength="200" /></FieldRow>
			<SellerItemFields v-model="form" />
			<FieldRow label="英語表記" :tip="SLUG_EDIT_TIP"
				><UInput v-model="form.slug" required maxlength="60"
			/></FieldRow>
			<FieldRow label="署名鍵" tip="共同制作の商品など、ほかの商品と鍵を分ける場合に変更してください。"
				><SelectField v-model="form.keyId" :items="itemKeys"
			/></FieldRow>
		</form>
		<FieldRow label="利用規約" :tip="LICENSE_TIP"><SellerLicense :item /></FieldRow>
		<template #footer
			><UButton class="ml-auto" @click="emit('close')">キャンセル</UButton
			><UButton icon="i-lucide-save" variant="solid" type="submit" form="seller-item">保存</UButton></template
		>
	</BaseModal>
</template>

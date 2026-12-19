<script setup lang="ts">
import type { SellerItem, SellerVariant } from "~~/shared/types"

const props = defineProps<{ variant: SellerVariant; item: SellerItem }>()
const { avatarNames } = useSync()
const { data, variantId, act } = useSeller()
const { ask } = useModals()
const reset = ref(0)
const keys = computed(() => {
	const all = data.value!.keys
	const inherited = all.find((k) => k.id === (props.item.keyId ?? data.value!.shopKeyId))
	return [
		{ label: `継承（${inherited?.name ?? "未設定"}）`, value: null as string | null },
		...all
			.filter((k) => k.id !== inherited?.id || k.id === props.variant.keyId)
			.map((k) => ({ label: k.name, value: k.id as string | null })),
	]
})

const EFFECTS = {
	packageId:
		"パッケージ ID を変更すると、購入者の環境では別の商品として扱われます。既存の購入者には更新が届きません。",
	slug: "公開 URL を変更します。書き出し時に以前の URL 用の移転情報も作成します。BOOTH の .avatance の差し替えが必要です。",
	url: "公開 URL を変更します。書き出し時に以前の URL 用の移転情報も作成します。以前の URL の公開を継続し、BOOTH の .avatance を差し替えてください。",
	keyId: "署名鍵を変更します。既存の購入者は新しい .avatance の登録まで更新を受信できません。BOOTH の .avatance の差し替えが必要です。",
	name: "",
}
async function patch(field: keyof typeof EFFECTS, value: string | null) {
	if (value !== null && field !== "url" && !value.trim()) return reset.value++
	if (!props.variant.exportedAt || !EFFECTS[field] || (await ask(EFFECTS[field], "変更", false)))
		await act(() => api("PATCH", `/seller/variants/${props.variant.id}`, { [field]: value }))
	reset.value++
}
const setAvatars = (avatars: string[]) => act(() => api("PATCH", `/seller/variants/${props.variant.id}`, { avatars }))
async function remove() {
	if (
		(await ask(`「${props.variant.name}」を削除します。公開済みのファイルは公開先に残ります。`, "削除")) &&
		(await act(() => api("DELETE", `/seller/variants/${props.variant.id}`), "削除しました。")).ok
	)
		variantId.value = null
}
</script>

<template>
	<section>
		<FoldSection title="バリエーションの設定">
			<div :key="reset" class="form justify-self-stretch">
				<FieldRow v-if="takesAvatarsNamed(item.category)" label="対応アバター" :tip="SELLER_VARIANT_AVATAR_TIP"
					><TagInput
						:model-value="variant.avatars"
						label="対応アバター"
						:suggestions="avatarNames"
						@update:model-value="setAvatars"
				/></FieldRow>
				<FieldRow label="バリエーション名"
					><DraftInput :value="variant.name" required maxlength="200" @change="patch('name', $event)"
				/></FieldRow>
				<FieldRow label="署名鍵" tip="通常は変更不要です。"
					><SelectField
						:items="keys"
						:model-value="variant.keyId"
						@update:model-value="patch('keyId', $event)"
				/></FieldRow>
				<FieldRow label="パッケージ ID" tip="購入者の環境で商品を識別する名前です。"
					><DraftInput
						:value="variant.packageId"
						required
						maxlength="214"
						@change="patch('packageId', $event)"
				/></FieldRow>
				<FieldRow label="英語表記" :tip="SLUG_EDIT_TIP"
					><DraftInput :value="variant.slug" required maxlength="60" @change="patch('slug', $event)"
				/></FieldRow>
				<FieldRow label="公開 URL" tip="空欄の場合はショップの公開 URL から自動で設定します。"
					><DraftInput
						:value="variant.customUrl ?? ''"
						:placeholder="variant.url"
						maxlength="1500"
						@change="patch('url', $event.trim() || null)"
				/></FieldRow>
				<div>
					<UButton icon="i-lucide-trash-2" color="error" @click="remove">バリエーションを削除</UButton>
				</div>
			</div>
		</FoldSection>
	</section>
</template>

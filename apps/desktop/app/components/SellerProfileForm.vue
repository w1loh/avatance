<script setup lang="ts">
import type { SellerProfile } from "~~/shared/types"

const props = defineProps<{ profile: SellerProfile | null }>()
const { saveProfile } = useSeller()
const form = reactive({ name: "", author: "", prefix: "" })
watch(
	() => props.profile,
	(profile) =>
		Object.assign(form, {
			name: profile?.name ?? "",
			author: profile?.author ?? "",
			prefix: profile?.prefix ?? "",
		}),
	{ immediate: true },
)
</script>

<template>
	<form id="seller-profile" class="pref" @submit.prevent="saveProfile({ ...form })">
		<h3>ショップ情報</h3>
		<div>
			<div class="columns">
				<FieldRow label="ショップ名" tip="購入者の VCC・ALCOM では販売元の名前として表示されます。"
					><UInput v-model="form.name" required maxlength="200"
				/></FieldRow>
				<FieldRow label="作者名" tip="購入者の Avatance と .avatance ファイルに表示されます。"
					><UInput v-model="form.author" required maxlength="200"
				/></FieldRow>
				<FieldRow
					label="パッケージ ID の先頭部分"
					tip="ほかの販売者と重複しない識別子です。「com.example.shop」のように半角の英小文字、数字、ピリオドで入力してください。追加する商品の ID に使用します。"
					><UInput v-model="form.prefix" required maxlength="150" placeholder="com.example.shop"
				/></FieldRow>
			</div>
			<div class="actions">
				<UButton icon="i-lucide-save" type="submit" :variant="profile ? 'outline' : 'solid'">保存</UButton>
			</div>
		</div>
	</form>
</template>

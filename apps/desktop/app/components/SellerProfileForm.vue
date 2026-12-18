<script setup lang="ts">
import type { SellerData } from "~~/shared/types"

const props = defineProps<{ data: SellerData }>()
const { attempt } = useNotice()
const { act } = useSeller()
const { ask } = useModals()
const form = reactive({ name: "", author: "", prefix: "", url: "", output: "", ...props.data.profile })
watch(
	() => props.data.profile?.url,
	(url) => (form.url = url ?? ""),
)

async function save() {
	const { profile, items } = props.data
	const open = items.flatMap((i) => i.variants).filter((v) => v.exportedAt && !v.customUrl).length
	if (
		profile &&
		open &&
		form.url.trim() &&
		form.url.replace(/\/*$/, "/") !== profile.url &&
		!(await ask(
			`公開済みの${open}件のバリエーションで、公開 URL を変更します。書き出し後に以前の公開先への移転情報の配置と、BOOTH の .avatance の差し替えが必要です。`,
			"変更",
			false,
		))
	)
		return
	await act(() => api("POST", "/seller", { ...form }), "保存しました。")
}
</script>

<template>
	<form class="pref" @submit.prevent="save">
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
				<FieldRow
					label="公開 URL"
					tip="出力先フォルダの内容を公開する場所の URL です。どのサービスの URL でも使用できます。未定の場合は空欄で保存し、最初の書き出しまでに入力してください。公開後に変更した場合は BOOTH の .avatance の差し替えが必要です。"
					:source="data.hosting?.url && form.url === data.hosting.url ? 'Cloudflare の公開先' : undefined"
					><UInput v-model="form.url" type="url" maxlength="1500" placeholder="未定の場合は空欄"
				/></FieldRow>
			</div>
			<FieldRow
				label="出力先フォルダ"
				tip="公開用のファイルを保存するフォルダです。GitHub Pages の場合は、リポジトリのフォルダを指定してください。空欄の場合は「ZIP で保存」を使用してください。"
				class="justify-self-stretch"
				><FolderInput v-model="form.output" title="出力先フォルダの選択" placeholder="D:\shop-index"
			/></FieldRow>
			<div class="actions">
				<UButton icon="i-lucide-save" type="submit">保存</UButton
				><UButton
					v-if="data.profile?.output"
					icon="i-lucide-folder-open"
					@click="attempt(() => api('POST', '/seller/output'))"
					>出力先を開く</UButton
				>
			</div>
		</div>
	</form>
</template>

<script setup lang="ts">
import type { SellerData } from "~~/shared/types"

type Method = "cloudflare" | "manual"
const props = defineProps<{ data: SellerData }>()
const { attempt } = useNotice()
const { act, saveProfile } = useSeller()
const { ask } = useModals()
const chosen = ref<Method>(props.data.hostingAvailable && !props.data.profile?.url ? "cloudflare" : "manual")
const method = computed<Method>(() => (props.data.hosting ? "cloudflare" : chosen.value))
const methods = [
	{
		label: "Cloudflare で自動公開",
		value: "cloudflare",
		description: "書き出しと同時に Avatance が公開します。アカウントは無料で作成できます。",
	},
	{
		label: "ほかのサービスに自分で公開",
		value: "manual",
		description: "GitHub Pages、ロリポップ！デプロイナウ、Netlify などに出力先フォルダの内容を置きます。",
	},
]
const form = reactive({ url: "", output: "" })
watch(
	() => props.data.profile,
	(profile) => Object.assign(form, { url: profile?.url ?? "", output: profile?.output ?? "" }),
	{ immediate: true },
)

async function choose(next: Method) {
	if (next === method.value) return
	if (props.data.hosting) {
		if (
			!(await ask(
				"Cloudflare との連携を解除して、ほかのサービスで公開します。公開 URL を変更した場合は BOOTH の .avatance の差し替えが必要です。",
				"解除",
				false,
			))
		)
			return
		if (!(await act(() => api("DELETE", "/seller/hosting"))).ok) return
	}
	chosen.value = next
}
const save = () => saveProfile(method.value === "manual" ? { ...form } : { output: form.output })
</script>

<template>
	<div id="seller-publishing" class="pref">
		<h3>
			更新インデックスの<span class="whitespace-nowrap">公開先<HelpTip :text="INDEX_TIP" /></span>
		</h3>
		<div>
			<p class="note">
				公開先はどのサービスでも使用できます。Cloudflare の場合だけ、Avatance が自動で公開します。
			</p>
			<URadioGroup
				v-if="data.hostingAvailable"
				:model-value="method"
				:items="methods"
				variant="card"
				class="justify-self-stretch"
				orientation="horizontal"
				legend="公開の方法"
				:ui="{ legend: 'sr-only', fieldset: 'grid grid-cols-2 gap-3', item: 'items-start' }"
				@update:model-value="choose($event as Method)"
			>
				<template #label="{ item }">
					<span class="flex items-center gap-2"
						><img v-if="item.value === 'cloudflare'" src="/cloudflare.webp" alt="" class="size-5" />{{
							item.label
						}}</span
					>
				</template>
			</URadioGroup>
			<SellerHosting v-if="method === 'cloudflare'" :hosting="data.hosting" :prefix="data.profile?.prefix" />
			<form class="form" @submit.prevent="save">
				<FieldRow
					v-if="method === 'manual'"
					label="公開 URL"
					tip="出力先フォルダの内容を公開する場所の URL です。未定の場合は空欄で保存し、最初の書き出しまでに入力してください。公開後に変更した場合は BOOTH の .avatance の差し替えが必要です。"
					><UInput
						v-model="form.url"
						type="url"
						maxlength="1500"
						placeholder="https://example.github.io/shop/"
				/></FieldRow>
				<FieldRow
					label="出力先フォルダ"
					:tip="
						method === 'manual'
							? '公開用のファイルを保存するフォルダです。GitHub Pages の場合は、リポジトリのフォルダを指定してください。'
							: '公開したファイルの控えを保存するフォルダです。PC の移行で復元に使用します。'
					"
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
			</form>
			<CheckField
				:model-value="data.page"
				label="商品の一覧を表示する index.html を作成"
				@update:model-value="act(() => api('POST', '/seller/page', { enabled: $event }))"
			/>
			<p class="note">
				公開 URL をブラウザで開いた場合に表示するページです。自分で作成した index.html
				が出力先にある場合は上書きしません。
			</p>
		</div>
	</div>
</template>

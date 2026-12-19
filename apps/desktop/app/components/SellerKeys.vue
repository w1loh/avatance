<script setup lang="ts">
import type { SellerData } from "~~/shared/types"

defineProps<{ data: SellerData }>()
const { toast } = useNotice()
const { act, tab } = useSeller()

async function restore() {
	const result = await act(() => api<{ restored: number; skipped: number }>("POST", "/seller/restore"))
	if (!result.ok) return
	const { restored } = result.value
	toast(
		restored ? `${restored}件のバリエーションを復元しました。` : "復元可能なバリエーションはありません。",
		!restored,
	)
	if (restored) tab.value = "items"
}
</script>

<template>
	<div class="prefs">
		<SellerProfileForm :data="data" />
		<SellerHosting :hosting="data.hosting" :available="data.hostingAvailable" :prefix="data.profile?.prefix" />
		<SellerKeyTable :data="data" />
		<div class="pref">
			<h3>
				トップページ<HelpTip
					text="公開 URL をブラウザで開いた場合に表示するページです。自分で作成した index.html が出力先にある場合は、上書きしません。"
				/>
			</h3>
			<div>
				<CheckField
					:model-value="data.page"
					label="商品の一覧を表示する index.html を作成"
					@update:model-value="act(() => api('POST', '/seller/page', { enabled: $event }))"
				/>
			</div>
		</div>
		<div v-if="data.profile?.output" class="pref">
			<h3>PC の移行</h3>
			<div>
				<p class="note">
					別の PC
					で書き出した商品を出力先フォルダの内容から復元します。先に、使用していた鍵のバックアップを読み込んでください。
				</p>
				<UButton icon="i-lucide-archive-restore" @click="restore">出力先から復元</UButton>
			</div>
		</div>
	</div>
</template>

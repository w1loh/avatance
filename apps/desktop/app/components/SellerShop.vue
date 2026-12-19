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
		<SellerProfileForm :profile="data.profile" />
		<SellerKeyTable :data="data" />
		<SellerPublishing
			v-if="data.profile"
			:profile="data.profile"
			:hosting="data.hosting"
			:hosting-available="data.hostingAvailable"
			:page="data.page"
		/>
		<div v-if="data.profile?.output && data.keys.length" class="pref">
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

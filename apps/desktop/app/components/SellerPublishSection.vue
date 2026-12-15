<script setup lang="ts">
import type { PublicCheck, SellerVariant } from "~~/shared/types"

const props = defineProps<{ variant: SellerVariant }>()
const { tryRead } = useNotice()
const { saveCard } = useSeller()
const checked = ref<PublicCheck | null>(null)
const checking = ref(false)
watch(
	() => props.variant.exportedAt,
	() => {
		checked.value = null
	},
)

async function verify() {
	checking.value = true
	checked.value =
		(await tryRead(() => api<PublicCheck>("POST", `/seller/variants/${props.variant.id}/verify`))).value ?? null
	checking.value = false
}
const save = () => saveCard(props.variant.id)
</script>

<template>
	<section>
		<h3>公開と BOOTH への登録</h3>
		<p class="note">
			{{
				variant.exportedAt
					? "出力先フォルダを公開した後、内容を確認してください。"
					: "書き出しの後に行う作業です。"
			}}
		</p>
		<div class="row">
			<UButton
				icon="i-lucide-globe"
				:loading="checking"
				:disabled="checking || !variant.exportedAt"
				@click="verify"
				>公開を確認</UButton
			>
		</div>
		<p v-if="checked" :class="checked.result === 'same' ? 'note' : 'problem'">{{ checked.message }}</p>
		<p class="note">
			{{
				variant.state === "card"
					? "署名鍵または公開 URL が変更されています。BOOTH のファイルを差し替えてください。"
					: "登録用の ZIP をダウンロードフォルダに保存し、展開せずに BOOTH の同じバリエーションに追加してください。バージョンごとの差し替えは不要です。"
			}}
		</p>
		<div class="row">
			<UButton
				icon="i-lucide-download"
				:variant="variant.exportedAt && !variant.cardSaved ? 'solid' : 'outline'"
				:disabled="!variant.usedKeyId || !variant.url"
				@click="save"
				>.avatance.zip を保存</UButton
			>
		</div>
	</section>
</template>

<script setup lang="ts">
import type { PublicCheck, SellerVariant } from "~~/shared/types"

const props = defineProps<{ variant: SellerVariant }>()
const { tryRead } = useNotice()
const { data, saveCard } = useSeller()
const hosted = computed(() => !!data.value?.hosting?.active)
const cardReady = computed(() => !!props.variant.usedKeyId && !!props.variant.url)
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
		<template v-if="variant.exportedAt">
			<p class="note">
				{{
					hosted
						? "書き出しと同時に Cloudflare に公開しています。公開中の内容を確認できます。"
						: "公開先に反映した後、内容を確認してください。"
				}}
			</p>
			<div class="row">
				<UButton icon="i-lucide-globe" :loading="checking" :disabled="checking" @click="verify"
					>公開を確認</UButton
				>
			</div>
			<p v-if="checked" :class="checked.result === 'same' ? 'note' : 'problem'">{{ checked.message }}</p>
		</template>
		<p v-if="!cardReady" class="note">公開先と署名鍵を設定した後に、BOOTH に登録する .avatance を保存できます。</p>
		<p v-else class="note">
			{{
				variant.state === "card"
					? "署名鍵または公開 URL が変更されています。BOOTH のファイルを差し替えてください。"
					: "登録用の ZIP をダウンロードフォルダに保存し、展開せずに BOOTH の同じバリエーションに追加してください。バージョンごとの差し替えは不要です。"
			}}
		</p>
		<div v-if="cardReady" class="row">
			<UButton
				icon="i-lucide-download"
				:variant="variant.exportedAt && !variant.cardSaved ? 'solid' : 'outline'"
				@click="save"
				>.avatance.zip を保存</UButton
			>
		</div>
	</section>
</template>

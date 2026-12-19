<script setup lang="ts">
import type { SellerVariant } from "~~/shared/types"

const props = defineProps<{ variant: SellerVariant }>()
const { data, busy, exportAll, openShop } = useSeller()
const unprepared = computed(() =>
	!props.variant.url
		? "seller-publishing"
		: data.value!.keys.find((k) => k.id === props.variant.usedKeyId)?.backedUpAt
			? null
			: "seller-keys",
)
const blocked = computed(() => props.variant.state === "draft" && props.variant.problems.length > 0)
const note = computed(() => {
	if (props.variant.state !== "ready") return `${formatDate(props.variant.exportedAt)} に書き出し済みです。`
	const pending = data.value!.pending
	const hosted = data.value!.hosting?.active ? "、Cloudflare に公開" : ""
	return `このバリエーションに署名し、出力先フォルダに保存${hosted}します。${pending > 1 ? `未書き出しの${pending}件をまとめて書き出す場合は、上部の「すべて書き出す」を使用してください。` : ""}`
})
const exportOne = () => exportAll([props.variant.id])
</script>

<template>
	<section>
		<h3>書き出し</h3>
		<div v-if="blocked" class="unmet">
			<p>書き出しに必要な対応</p>
			<ul class="problem">
				<li v-for="p in variant.problems" :key="p">{{ p }}</li>
			</ul>
			<UButton v-if="unprepared" icon="i-lucide-store" @click="openShop(unprepared)">ショップ設定を開く</UButton>
		</div>
		<p v-else-if="variant.state === 'ready' || variant.exportedAt" class="note">{{ note }}</p>
		<div class="row">
			<UButton
				icon="i-lucide-file-output"
				:variant="variant.state === 'ready' ? 'solid' : 'outline'"
				:loading="busy"
				:disabled="busy || variant.state !== 'ready'"
				@click="exportOne"
				>このバリエーションを書き出す</UButton
			>
		</div>
	</section>
</template>

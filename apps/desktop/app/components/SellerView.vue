<script setup lang="ts">
import type { SellerItem } from "~~/shared/types"

const { sellerRequest } = useRequests()
const { data, tab, item, openItem, variantId, exported, busy, load, isFresh, exportAll, archive, openShop } =
	useSeller()
const creating = ref(false)
const tabs = [
	{ label: "商品管理", value: "items", icon: "i-lucide-shirt" },
	{ label: "ショップ設定", value: "shop", icon: "i-lucide-store" },
]
const shopKey = computed(() => data.value?.keys.find((k) => k.id === data.value!.shopKeyId))
const unsaved = computed(
	() =>
		data.value?.keys.find((k) => k.uses && !k.backedUpAt) ??
		(shopKey.value?.backedUpAt ? undefined : shopKey.value),
)
const steps = computed(() => {
	const current = data.value
	if (!current) return []
	return [
		{ label: "ショップ情報の入力", section: "seller-profile", done: !!current.profile },
		{ label: "ショップ鍵の発行", section: "seller-keys", done: !!shopKey.value },
		{ label: "鍵のバックアップの作成", section: "seller-keys", done: !!shopKey.value && !unsaved.value },
		{ label: "公開先の設定（書き出しまでに必要）", section: "seller-publishing", done: !!current.profile?.url },
	].filter((step) => !step.done)
})
function waiting(target: SellerItem) {
	const count = target.variants.filter((v) => v.state === "ready").length
	return count ? `・未書き出し ${count}件` : ""
}

useLive(load, { domains: ["seller"], fresh: isFresh })
watch(
	() => data.value?.profile,
	(profile, before) => {
		if (data.value && !profile && before === undefined) tab.value = "shop"
	},
)
</script>

<template>
	<section class="page" :class="{ 'seller-page': tab === 'items' && data?.items.length }">
		<PageBar>
			<header class="page-head">
				<h2>販売者</h2>
				<HelpTip text="自分の商品を販売している場合に使用します。購入した素材の管理には不要です。" /><span
					class="spacer"
				/>
				<template v-if="data && tab === 'items' && data.items.length">
					<small v-if="data.pending">未書き出し {{ data.pending }}件</small>
					<UTooltip
						text="公開用のファイルを1つの ZIP にまとめて保存します。展開した内容を公開先にそのまま配置してください。"
						><UButton icon="i-lucide-file-archive" :disabled="busy" @click="archive()"
							>ZIP で保存</UButton
						></UTooltip
					>
					<UTooltip
						:text="`入力が完了したバージョンに署名し、出力先フォルダに保存${data.hosting?.active ? '、Cloudflare に公開' : ''}します。`"
						><UButton
							icon="i-lucide-file-output"
							:variant="variantId ? 'outline' : 'solid'"
							:loading="busy"
							:disabled="busy || !data.pending"
							@click="exportAll()"
							>すべて書き出す</UButton
						></UTooltip
					>
				</template>
			</header>
			<div class="filter-bar">
				<UTabs v-model="tab" :items="tabs" :content="false" variant="link" aria-label="販売者の画面の切替" />
			</div>
		</PageBar>
		<template v-if="data">
			<div v-if="steps.length" class="steps">
				<p>販売の準備として、残り{{ steps.length }}件の作業があります。</p>
				<ol>
					<li v-for="step in steps" :key="step.label">
						<UButton
							variant="link"
							class="p-0 underline underline-offset-2"
							@click="openShop(step.section)"
							>{{ step.label }}</UButton
						>
					</li>
				</ol>
			</div>
			<div v-else-if="tab === 'shop' && !data.items.length" class="steps">
				<p>販売の準備が完了しました。次に商品を追加してください。</p>
				<UButton variant="solid" icon="i-lucide-arrow-right" @click="tab = 'items'">商品管理を開く</UButton>
			</div>
			<template v-if="tab === 'items'">
				<p v-if="data.profile" class="note">
					公開先: {{ data.profile.url || "未定" }}<br />出力先: {{ data.profile.output || "未指定" }}
				</p>
				<p v-if="!data.items.length" class="empty">
					自分の商品の更新を購入者の Avatance と VCC・ALCOM に配信するための画面です。BOOTH
					に登録済みの商品と、そのバリエーションを追加してください。公開対象は更新情報のみで、商品のファイルは含まれていません。
				</p>
				<div v-if="item" class="seller-panes">
					<nav aria-label="商品">
						<ul>
							<li v-for="i in data.items" :key="i.id">
								<button
									type="button"
									:class="{ on: i.id === item.id }"
									:aria-current="i.id === item.id"
									@click="openItem(i)"
								>
									<span class="thumb small"
										><img v-if="i.thumbnail" :src="sellerImage(i.thumbnail)!" alt="" /><UIcon
											v-else
											name="i-lucide-image"
									/></span>
									<span
										><strong>{{ i.name }}</strong
										><small>{{ i.variants.length }}種類{{ waiting(i) }}</small></span
									>
								</button>
							</li>
						</ul>
						<UButton icon="i-lucide-plus" @click="creating = true">商品を追加</UButton>
					</nav>
					<SellerProduct :key="item.id" :item="item" />
				</div>
				<div v-else>
					<UButton icon="i-lucide-plus" variant="solid" :disabled="!data.profile" @click="creating = true"
						>商品を追加</UButton
					>
				</div>
			</template>
			<SellerShop v-else :data="data" />
		</template>

		<SellerCreate v-if="creating" @close="creating = false" />
		<SellerTarget v-if="data && sellerRequest" :request="sellerRequest" :data="data" />
		<SellerExported v-if="exported" :result="exported" @close="exported = null" />
	</section>
</template>

<script setup lang="ts">
const { state, live, product } = useSync()
const { attempt } = useNotice()
const updates = computed(() =>
	state.value!.indexes.filter(
		(p) =>
			!product(p.productId)?.hidden &&
			p.releases[0] &&
			!p.releases[0].ready &&
			!p.releases[0].blocked &&
			!p.releases[0].removed,
	),
)
const conflicts = computed(() => state.value!.conflicts.filter((c) => !c.confirmed))
const manual = computed(() =>
	live.value
		.filter((p) => p.kind === "manual")
		.sort((a, b) => (a.checkedAt ?? "").localeCompare(b.checkedAt ?? "") || a.createdAt.localeCompare(b.createdAt)),
)
const tab = ref<"indexed" | "manual">(updates.value.length || conflicts.value.length ? "indexed" : "manual")
const tabs = computed(() => [
	{
		label: `配布インデックス（${updates.value.length + conflicts.value.length}）`,
		value: "indexed",
		icon: "i-lucide-rss",
	},
	{ label: `非対応（${manual.value.length}）`, value: "manual", icon: "i-lucide-eye" },
])
</script>

<template>
	<section class="page">
		<PageBar>
			<header class="page-head">
				<h2>更新の確認</h2>
				<HelpTip text="購入した素材に新しいバージョンがあるか、定期的に確認するための画面です。" /><span
					class="spacer"
				/>
				<UTooltip
					text="購入済みの商品の一覧を表示します。拡張を接続したブラウザでは未取得のファイルに印が付きます。"
					><UButton icon="i-lucide-external-link" @click="attempt(() => api('POST', '/library/open'))"
						>BOOTH のライブラリを開く</UButton
					></UTooltip
				>
			</header>
			<div class="filter-bar">
				<SideScroll
					><UTabs v-model="tab" :items="tabs" :content="false" variant="link" aria-label="更新の確認の分類"
				/></SideScroll>
			</div>
		</PageBar>
		<CheckIndexed v-if="tab === 'indexed'" :conflicts="conflicts" :updates="updates" />
		<CheckManual v-else :products="manual" />
	</section>
</template>

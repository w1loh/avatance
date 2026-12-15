<script setup lang="ts">
import type { SellerItem, SellerVariant } from "~~/shared/types"

const props = defineProps<{ item: SellerItem }>()
const { data, variantId, act } = useSeller()
const { ask } = useModals()
const creating = ref(false)
const editing = ref(false)
const LABELS = { draft: "下書き", ready: "未書き出し", card: ".avatance の差し替えが必要", exported: "書き出し済み" }
const TONES = { draft: "warn", ready: "warn", card: "warn", exported: "ok" } as const
const keyName = computed(() => data.value!.keys.find((k) => k.id === props.item.keyId)?.name)
const latest = (v: SellerVariant) =>
	[v.versions.find((r) => r.state !== "draft")?.version, v.versions.find((r) => r.state === "draft")?.version]
		.filter(Boolean)
		.join(" → ")

async function remove() {
	if (
		await ask(
			`「${props.item.name}」と、すべてのバリエーションを削除します。公開済みのファイルは公開先に残ります。`,
			"削除",
		)
	)
		await act(() => api("DELETE", `/seller/items/${props.item.id}`), "削除しました。")
}
const menu = [
	[
		{
			label: "商品を削除",
			icon: "i-lucide-trash-2",
			color: "error" as const,
			onSelect: () => {
				remove()
			},
		},
	],
]
</script>

<template>
	<section class="seller-product">
		<div class="row">
			<h3>{{ item.name }}</h3>
			<span class="spacer" />
			<UButton icon="i-lucide-settings-2" @click="editing = true">商品の設定</UButton>
			<UDropdownMenu :items="menu" :content="{ align: 'end' }"
				><UButton icon="i-lucide-ellipsis" variant="ghost" :aria-label="`${item.name} の操作`"
			/></UDropdownMenu>
		</div>
		<SellerImage
			:src="sellerImage(item.thumbnail)"
			@change="act(() => api('PATCH', `/seller/items/${item.id}`, { thumbnail: $event }))"
		/>
		<p v-if="keyName" class="note">署名鍵: {{ keyName }}</p>
		<div class="row">
			<h4>バリエーション</h4>
			<span class="spacer" /><UButton icon="i-lucide-plus" @click="creating = true">バリエーションを追加</UButton>
		</div>
		<table v-if="item.variants.length" v-columns="'seller-variants'" class="list seller-list">
			<thead>
				<tr>
					<th data-grow>バリエーション</th>
					<th data-width="120">最新のバージョン</th>
					<th data-width="160">状態</th>
				</tr>
			</thead>
			<tbody>
				<tr
					v-for="v in item.variants"
					:key="v.id"
					:class="{ on: variantId === v.id }"
					@click="variantId = v.id"
				>
					<td>
						<button type="button" class="row-name">{{ v.name }}</button>
						<p class="note">{{ v.packageId }}</p>
					</td>
					<td>{{ latest(v) }}</td>
					<td>
						<span class="state" :data-tone="TONES[v.state]">{{ LABELS[v.state] }}</span>
						<p v-if="v.state === 'draft' && v.problems.length" class="note">
							{{ shortList(v.problems, 2) }}
						</p>
					</td>
				</tr>
			</tbody>
		</table>
		<p v-else class="note">バリエーションは未登録です。</p>
		<SellerCreate v-if="creating" :item="item" @close="creating = false" />
		<SellerItemModal v-if="editing" :item="item" @close="editing = false" />
	</section>
</template>

<script setup lang="ts">
import { CHECK_LIMIT, type ProductSummary } from "~~/shared/types"

const props = defineProps<{ products: ProductSummary[] }>()
const { selected } = useNav()
const { toast } = useNotice()
const { check } = useProductActions()
const { categoryNames, values } = useFilters()
const { marked, marquee, markedIds, allMarked, mark, toggleAll } = useMarked(() => props.products.map((p) => p.id))
const shown = useGradual(() => props.products)
const busy = ref(false)
const chosen = computed(() => props.products.filter((p) => markedIds.value.has(p.id)))
const next = computed(() => chosen.value.filter((p) => p.url).slice(0, CHECK_LIMIT))

async function confirm(ids: string[], open: boolean) {
	busy.value = true
	if ((await check(ids, open)).ok) {
		marked.value = marked.value.filter((id) => !ids.includes(id))
		if (open && chosen.value.length && !next.value.length)
			toast(`${chosen.value.length}件は、商品ページの URL が未登録です。`, true)
	}
	busy.value = false
}
</script>

<template>
	<h3>
		手動確認の対象<HelpTip
			text="更新の有無は商品ページで目視により確認してください。新しいファイルをダウンロードすると「未整理」に追加されます。"
		/>
	</h3>
	<p class="note">商品を選択し、商品ページをまとめて開いてください。最終確認日の古い順に表示しています。</p>
	<p v-if="!products.length" class="empty">手動確認の対象はありません。</p>
	<template v-else>
		<PageBar name="bar">
			<SideScroll class="bulk">
				<SelectAllCheck :state="allMarked" @toggle="toggleAll" />
				<span class="note">{{ marked.length }}件を選択中</span>
				<UTooltip
					:text="`選択した商品の BOOTH などのページをブラウザで開き、本日を最終確認日として記録します。一度に開くページは${CHECK_LIMIT}件までで、残りの選択は維持されます。`"
					><UButton
						icon="i-lucide-external-link"
						variant="solid"
						:disabled="busy || !next.length"
						@click="
							confirm(
								next.map((p) => p.id),
								true,
							)
						"
						>商品ページを開く{{
							next.length
								? `（${chosen.length > next.length ? `${chosen.length}件中 ` : ""}${next.length}件）`
								: ""
						}}</UButton
					></UTooltip
				>
				<UTooltip text="ページを開かずに本日を最終確認日として記録します。"
					><UButton
						icon="i-lucide-check"
						:disabled="busy || !marked.length"
						@click="confirm([...marked], false)"
						>確認済みにする</UButton
					></UTooltip
				>
			</SideScroll>
		</PageBar>
		<table v-columns="'check'" class="list">
			<thead>
				<tr>
					<th data-width="28" />
					<th data-grow>商品</th>
					<th data-width="90">種類</th>
					<th data-width="140">対応アバター</th>
					<th data-width="140">登録済みのバージョン</th>
					<th data-width="110">最終確認日</th>
				</tr>
			</thead>
			<tbody>
				<ProductRow
					v-for="p in shown"
					:key="p.id"
					v-memo="[
						p,
						selected === p.id,
						markedIds.has(p.id),
						categoryNames.get(p.categoryId ?? ''),
						values(p, 'avatars').join(),
					]"
					:data-mark="p.id"
					:product="p"
					:note="[p.shop, p.url ? '' : '商品ページの URL が未登録'].filter(Boolean).join(' / ')"
					:on="selected === p.id"
					:marked="markedIds.has(p.id)"
					@open="selected = p.id"
					@mark="mark(p.id)"
					@drag="dragProducts($event, p.id, marked)"
				>
					<td>{{ categoryNames.get(p.categoryId ?? "") }}</td>
					<td>{{ shortList(values(p, "avatars")) }}</td>
					<td>{{ p.latestLabel }}</td>
					<td class="date">{{ formatDate(p.checkedAt) || "未確認" }}</td>
				</ProductRow>
			</tbody>
		</table>
	</template>
	<MarqueeBox :marquee="marquee" />
</template>

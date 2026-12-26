<script setup lang="ts">
import type { ProductSummary } from "~~/shared/types"

const { state, products: all, live } = useSync()
const { view, folderId, selected, go, settingsTab } = useNav()
const { releaseRequest } = useRequests()
const { purge, trash } = useProductActions()
const { filters, category, period, query, values, matches, isLead, indexStates, categoryNames, clear } = useFilters()
const { take } = useIntake()
const { scale, zoom } = useItemScale()
const layout = ref<"card" | "list">(localStorage.getItem("layout") === "list" ? "list" : "card")
watch(layout, (value) => localStorage.setItem("layout", value))

const sort = ref(localStorage.getItem("sort") ?? "new")
watch(sort, (value) => localStorage.setItem("sort", value))
const sorts = [
	{ label: "追加が新しい順", value: "new" },
	{ label: "名前順", value: "name" },
	{ label: "ショップ順", value: "shop" },
	{ label: "追加が古い順", value: "old" },
	{ label: "登録したバージョンが新しい順", value: "release" },
	{ label: "確認日が古い順", value: "check" },
]

const trashed = computed(() => view.value === "trash")
const folderIds = computed(() => {
	if (!folderId.value) return null
	const ids = new Set([folderId.value])
	for (let size = 0; size !== ids.size;) {
		size = ids.size
		for (const f of state.value!.folders) if (f.parentId && ids.has(f.parentId)) ids.add(f.id)
	}
	return ids
})
const listed = computed(() => (trashed.value ? all.value.filter((p) => p.deletedAt) : live.value))
const scope = computed(() => listed.value.filter((p) => !folderIds.value || folderIds.value.has(p.folderId ?? "")))

const products = computed(() => {
	const found = scope.value.filter((p) => matches(p))
	const text = new Intl.Collator("ja").compare
	const order: Record<string, (a: ProductSummary, b: ProductSummary) => number> = {
		old: (a, b) => text(a.createdAt, b.createdAt),
		release: (a, b) => text(b.latestAt ?? "", a.latestAt ?? ""),
		check: (a, b) => text(a.checkedAt ?? "", b.checkedAt ?? ""),
		name: (a, b) => text(a.name, b.name),
		shop: (a, b) => text(a.shop, b.shop) || text(a.name, b.name),
	}
	if (order[sort.value]) found.sort(order[sort.value])
	return [...found.filter(isLead), ...found.filter((p) => !isLead(p))]
})
const { marked, marquee, markedIds, mark } = useMarked(() => products.value.map((p) => p.id), selected)
const shown = useGradual(
	() => products.value,
	() => layout.value,
)
watch([view, folderId], () => {
	marked.value = []
})
watch([folderId, category, period, query, sort, layout, filters], scrollMainToTop)

const title = computed(() =>
	trashed.value ? "ゴミ箱" : (state.value!.folders.find((f) => f.id === folderId.value)?.name ?? "すべての商品"),
)

useListKeys({
	ids: () => products.value.map((p) => p.id),
	marked,
	selected,
	remove() {
		if (trashed.value) {
			if (marked.value.length) purge(marked.value)
		} else trash(marked.value.length ? marked.value : [selected.value!])
	},
})
const stocked = computed(() => !!listed.value.length)
</script>

<template>
	<section class="page products" :style="{ '--scale': scale / 100 }" @wheel="zoom">
		<PageBar>
			<header class="page-head">
				<h2>{{ title }}<small>{{ products.length }}</small></h2>
				<HelpTip
					v-if="!trashed"
					text="商品をクリックすると詳細を表示します。画像の左上にあるチェック、Ctrl または Shift を押しながらのクリック、余白からのドラッグ、Ctrl+A で複数選択すると、フォルダ、タグ、対応アバターの一括設定が可能です。矢印キーで商品の移動、Delete キーでゴミ箱への移動、Esc キーで選択の解除も可能です。"
				/>
				<HelpTip
					v-else
					text="復元または完全な削除が可能です。完全に削除するまでファイルは保存されたままです。"
				/>
				<span class="spacer" />
				<ItemScale />
				<SelectField
					v-model="sort"
					:items="sorts"
					icon="i-lucide-arrow-up-down"
					variant="ghost"
					class="w-52"
					aria-label="並び順"
				/>
				<div class="flex" role="group" aria-label="表示">
					<UButton
						icon="i-lucide-layout-grid"
						variant="ghost"
						active-variant="soft"
						:active="layout === 'card'"
						aria-label="画像"
						:aria-pressed="layout === 'card'"
						@click="layout = 'card'"
					/>
					<UButton
						icon="i-lucide-list"
						variant="ghost"
						active-variant="soft"
						:active="layout === 'list'"
						aria-label="リスト"
						:aria-pressed="layout === 'list'"
						@click="layout = 'list'"
					/>
				</div>
				<UTooltip
					v-if="!trashed"
					text="素材のファイルとバージョンを登録します。商品が未登録の場合は同時に登録します。"
					><UButton icon="i-lucide-package-plus" variant="solid" @click="releaseRequest = {}"
						>リリースを作成</UButton
					></UTooltip
				>
			</header>

			<ProductFilterBar :scope="scope" :stocked="stocked" />
		</PageBar>

		<div v-if="!products.length" class="empty">
			<template v-if="scope.length"
				><p>条件に一致する商品がありません。</p>
				<UButton icon="i-lucide-funnel-x" @click="clear">絞り込みを解除</UButton></template
			>
			<template v-else-if="trashed"><p>ゴミ箱は空です。</p></template>
			<template v-else>
				<p>ZIP や unitypackage をこの画面にドロップすると、登録を開始します。</p>
				<p>フォルダのドロップで手持ちの素材の一括登録が可能です。</p>
				<p v-if="!state!.extension">ブラウザの拡張と VCC・ALCOM の接続は設定から行ってください。</p>
				<div class="row pt-3">
					<FileButton accept=".zip,.unitypackage" @choose="take($event)" />
					<UButton
						v-if="!state!.extension"
						icon="i-lucide-settings"
						@click="((settingsTab = 'link'), go('settings'))"
						>設定を開く</UButton
					>
				</div>
			</template>
		</div>

		<ProductMenu v-else v-slot="{ pick }" :marked="marked" :trashed="trashed">
			<ul v-if="layout === 'card'" class="cards" @contextmenu.capture="pick">
				<ProductCard
					v-for="p in shown"
					:key="p.id"
					v-memo="[p, selected === p.id, markedIds.has(p.id), indexStates.get(p.id), isLead(p)]"
					:data-mark="p.id"
					:product="p"
					:on="selected === p.id"
					:marked="markedIds.has(p.id)"
					:lead="isLead(p)"
					:index="indexStates.get(p.id)"
					@open="selected = p.id"
					@mark="mark(p.id)"
					@drag="dragProducts($event, p.id, marked)"
				/>
			</ul>

			<table v-else v-columns="'products'" class="list" @contextmenu.capture="pick">
				<thead>
					<tr>
						<th data-width="28" />
						<th data-grow>商品</th>
						<th data-width="90">種類</th>
						<th data-width="120">対応アバター</th>
						<th data-width="100">バージョン</th>
						<th data-width="100">追加日</th>
						<th data-width="145">状態</th>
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
							indexStates.get(p.id),
							isLead(p),
							values(p, 'avatars').join(),
							categoryNames.get(p.categoryId ?? ''),
						]"
						:data-mark="p.id"
						:product="p"
						:on="selected === p.id"
						:marked="markedIds.has(p.id)"
						:lead="isLead(p)"
						@open="selected = p.id"
						@mark="mark(p.id)"
						@drag="dragProducts($event, p.id, marked)"
					>
						<td>{{ categoryNames.get(p.categoryId ?? "") }}</td>
						<td>{{ shortList(values(p, "avatars")) }}</td>
						<td>{{ p.latestLabel }}</td>
						<td class="date">{{ formatDate(p.createdAt) }}</td>
						<td><ProductStates :product="p" :index="indexStates.get(p.id)" :lead="isLead(p)" /></td>
					</ProductRow>
				</tbody>
			</table>
		</ProductMenu>

		<ProductBulkBar v-model="marked" :trashed="trashed" :hidden="marquee.active.value" />
		<MarqueeBox :marquee="marquee" />
	</section>
</template>

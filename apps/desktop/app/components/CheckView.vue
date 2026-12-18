<script setup lang="ts">
import { CHECK_LIMIT } from "~~/shared/types"

const { state, product, products } = useSync()
const { selected } = useNav()
const { attempt, toast } = useNotice()
const { check } = useProductActions()
const updates = computed(() =>
	state.value!.indexes.filter(
		(p) => p.releases[0] && !p.releases[0].ready && !p.releases[0].blocked && !p.releases[0].removed,
	),
)
const conflicts = computed(() => state.value!.conflicts.filter((c) => !c.confirmed))
const manual = computed(() =>
	products.value
		.filter((p) => p.kind === "manual" && !p.deletedAt)
		.sort((a, b) => (a.checkedAt ?? "").localeCompare(b.checkedAt ?? "") || a.createdAt.localeCompare(b.createdAt)),
)
const { categoryNames } = useFilters()
const { marked, marquee, markedIds, allMarked, mark, toggleAll } = useMarked(() => manual.value.map((p) => p.id))
const shown = useGradual(() => manual.value)
const busy = ref(false)
const chosen = computed(() => manual.value.filter((p) => markedIds.value.has(p.id)))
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
		</PageBar>
		<template v-if="conflicts.length">
			<h3>
				同名のパッケージ<HelpTip
					text="VCC・ALCOM は、登録済みの全リポジトリから最も大きいバージョンを選択します。意図しないリポジトリのパッケージが導入される可能性があります。"
				/>
			</h3>
			<p class="note">
				VCC・ALCOM のほかのリポジトリに同じ名前のパッケージがあります。VCC・ALCOM
				での更新前に配布元を確認してください。見覚えのないリポジトリは VCC・ALCOM で削除してください。
			</p>
			<table v-columns="'check-repos'" class="list">
				<thead>
					<tr>
						<th data-grow>商品</th>
						<th data-width="140">Avatance</th>
						<th data-width="200">ほかのリポジトリ</th>
						<th />
					</tr>
				</thead>
				<tbody>
					<tr
						v-for="c in conflicts"
						:key="`${c.vpmName} ${c.repository.key}`"
						:class="{ on: selected === c.productId }"
						@click="selected = c.productId"
					>
						<td>
							<ProductCell :product="product(c.productId)" :name="c.name" :note="c.vpmName"
								><button type="button" class="row-name">{{ c.name }}</button></ProductCell
							>
						</td>
						<td>{{ c.version }}</td>
						<td>
							{{ c.repository.version }}
							<p class="note">{{ c.repository.name }}</p>
							<p class="note">{{ c.repository.key }}</p>
						</td>
						<td>
							<UTooltip
								text="信頼できる配布元の場合に押してください。この組み合わせの警告を以後は表示しません。"
								><UButton
									icon="i-lucide-check"
									@click.stop="
										attempt(() =>
											api('POST', '/conflicts/confirm', {
												vpmName: c.vpmName,
												key: c.repository.key,
											}),
										)
									"
									>警告を解除</UButton
								></UTooltip
							>
						</td>
					</tr>
				</tbody>
			</table>
		</template>
		<template v-if="updates.length">
			<h3>未取得の新しいバージョン</h3>
			<p class="note">VCC・ALCOM でプロジェクトを更新すると、ブラウザで取得を開始します。</p>
			<table v-columns="'check-updates'" class="list">
				<thead>
					<tr>
						<th data-grow>商品</th>
						<th data-width="140">新しいバージョン</th>
					</tr>
				</thead>
				<tbody>
					<tr
						v-for="p in updates"
						:key="p.packageId"
						:class="{ on: selected === p.productId }"
						@click="selected = p.productId"
					>
						<td>
							<ProductCell
								:product="product(p.productId)"
								:name="p.name"
								:note="product(p.productId)?.shop"
								><button type="button" class="row-name">{{ p.name }}</button></ProductCell
							>
						</td>
						<td>{{ p.releases[0]!.version }}</td>
					</tr>
				</tbody>
			</table>
		</template>
		<h3>
			手動確認の対象<HelpTip
				text="更新の有無は商品ページで目視により確認してください。新しいファイルをダウンロードすると「未整理」に追加されます。"
			/>
		</h3>
		<p class="note">商品を選択し、商品ページをまとめて開いてください。最終確認日の古い順に表示しています。</p>
		<p v-if="!manual.length" class="empty">手動確認の対象はありません。</p>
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
						v-memo="[p, selected === p.id, markedIds.has(p.id), categoryNames.get(p.categoryId ?? '')]"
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
						<td>{{ shortList(p.avatars) }}</td>
						<td>{{ p.latestLabel }}</td>
						<td class="date">{{ formatDate(p.checkedAt) || "未確認" }}</td>
					</ProductRow>
				</tbody>
			</table>
		</template>
		<MarqueeBox :marquee="marquee" />
	</section>
</template>

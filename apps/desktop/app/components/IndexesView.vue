<script setup lang="ts">
import type { IndexSource } from "~~/shared/types"

const { state, product } = useSync()
const { selected } = useNav()
const { offerId } = useRequests()
const { attempt, toast } = useNotice()
const { takeCards } = useIntake()
const { ask } = useModals()
const busy = ref(false)

async function refreshAll() {
	busy.value = true
	await attempt(() => api("POST", "/indexes/refresh"), "更新を確認しました。")
	busy.value = false
}
async function remove(index: IndexSource) {
	if (await ask(`「${index.name}」の登録を解除します。商品の一覧と VCC・ALCOM からも除外されます。`, "解除"))
		await attempt(() => api("DELETE", `/indexes/${index.packageId}`), "解除しました。")
}
async function choose(files: File[]) {
	const rest = await takeCards(files)
	if (rest.length) toast(`${rest[0]!.name}: 登録用の .avatance を含んでいません。`, true)
}
</script>

<template>
	<section class="page">
		<PageBar>
			<header class="page-head">
				<h2>配布インデックス</h2>
				<HelpTip
					text="販売者が公開する更新情報です。商品に .avatance ファイルが付属している場合に登録可能です。付属していない商品は登録不要です。"
				/><span class="spacer" />
				<UButton v-if="state!.indexes.length" icon="i-lucide-refresh-cw" :disabled="busy" @click="refreshAll"
					>更新を確認</UButton
				>
				<FileButton accept=".avatance,.zip" @choose="choose" />
			</header>
			<p class="note">
				BOOTH の商品に付属する .avatance ファイルを、この画面にドロップして登録してください。ZIP
				のままでも登録可能です。登録により更新の自動確認と Packages
				導入が可能になります。商品のファイルの取得には BOOTH での購入が必要です。
			</p>
		</PageBar>

		<template v-if="state!.offers.length">
			<h3>確認待ち</h3>
			<table v-columns="'index-offers'" class="list">
				<thead>
					<tr>
						<th data-grow>商品</th>
						<th data-width="200">入手元</th>
						<th />
					</tr>
				</thead>
				<tbody>
					<tr v-for="offer in state!.offers" :key="offer.packageId">
						<td><ProductCell :name="offer.name" :note="offer.packageId" /></td>
						<td>{{ offer.item?.name ?? "入手元は未確認" }}</td>
						<td><UButton variant="solid" @click="offerId = offer.packageId">内容を確認</UButton></td>
					</tr>
				</tbody>
			</table>
		</template>

		<template v-if="state!.indexes.length">
			<h3 v-if="state!.offers.length">登録済み</h3>
			<table v-columns="'indexes'" class="list">
				<thead>
					<tr>
						<th data-grow>商品</th>
						<th data-width="120">最新のバージョン</th>
						<th data-width="180">公開先</th>
						<th data-width="100">確認日</th>
						<th />
					</tr>
				</thead>
				<tbody>
					<tr
						v-for="index in state!.indexes"
						:key="index.packageId"
						:class="{ on: selected === index.productId }"
						@click="selected = index.productId"
					>
						<td>
							<ProductCell :product="product(index.productId)" :name="index.name" :note="index.packageId"
								><button type="button" class="row-name">{{ index.name }}</button></ProductCell
							>
							<p v-if="index.error" class="problem whitespace-normal">{{ index.error }}</p>
						</td>
						<td>
							{{ index.releases.find((r) => !r.removed)?.version ?? "配布終了" }}
							<p v-if="index.releases[0]?.blocked" class="problem whitespace-normal">
								{{ index.releases[0].blocked }}
							</p>
						</td>
						<td>{{ host(index.url) }}</td>
						<td class="date">{{ formatDate(index.fetchedAt) }}</td>
						<td><UButton icon="i-lucide-unlink" @click.stop="remove(index)">解除</UButton></td>
					</tr>
				</tbody>
			</table>
		</template>
		<p v-else-if="!state!.offers.length" class="empty">登録済みの配布インデックスはありません。</p>
	</section>
</template>

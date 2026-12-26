<script setup lang="ts">
import type { AlcomOverview } from "~~/shared/types"

type Shop = AlcomOverview["shops"][number]

const { state } = useSync()
const { attempt } = useNotice()
const { data: view } = useLive(() => api<AlcomOverview>("GET", "/alcom"), { domains: ["library", "indexes"] })
const text = ref("")
const query = ref("")
const repository = ref<string | null>(null)
const busy = ref("")

const shops = computed(
	() => view.value?.shops.filter((s) => foldText(s.shop).includes(foldText(text.value.trim()))) ?? [],
)
const repositories = computed(() => [
	{ label: "すべてのリポジトリ", value: null },
	...["Avatance", ...(view.value?.shops.filter((s) => s.enabled).map((s) => s.shop) ?? [])].map((name) => ({
		label: name,
		value: name,
	})),
])
const packages = computed(
	() =>
		view.value?.packages.filter(
			(p) =>
				(!repository.value || p.source === repository.value) &&
				foldText(`${p.displayName} ${p.id}`).includes(foldText(query.value.trim())),
		) ?? [],
)
const owned = computed(() => state.value!.products.filter((p) => !p.deletedAt))
const linkedByShop = computed(() => {
	const counts = new Map<string, number>()
	for (const p of owned.value) if (p.published) counts.set(p.shop, (counts.get(p.shop) ?? 0) + 1)
	return counts
})
const linkedTotal = computed(() => owned.value.filter((p) => p.published).length)
const linked = (shop: string) => linkedByShop.value.get(shop) ?? 0
const time = (value: string | null) =>
	value ? new Date(value).toLocaleString("ja-JP", { dateStyle: "short", timeStyle: "short" }) : ""

watch(repositories, (list) => {
	if (!list.some((r) => r.value === repository.value)) repository.value = null
})

const add = (id?: string) => attempt(() => api("POST", "/alcom", { id }))
async function toggle(shop: Shop, enabled: boolean) {
	busy.value = shop.shop
	await attempt(
		() => api("POST", "/alcom/shops", { shop: shop.shop, enabled }),
		enabled
			? `「${shop.shop}」を分割しました。続けて「VCC・ALCOM に追加」を選択してください。`
			: `「${shop.shop}」の商品を Avatance に戻しました。`,
	)
	busy.value = ""
}
async function link(published: boolean, shop?: string) {
	const ids = owned.value
		.filter((p) => p.published !== published && (shop === undefined || p.shop === shop))
		.map((p) => p.id)
	busy.value = shop ?? "すべて"
	await attempt(
		() => api("POST", "/products/bulk", { ids, published }),
		published
			? `${ids.length}件の商品の Packages 導入を有効にしました。`
			: `${ids.length}件の商品の Packages 導入を無効にしました。`,
	)
	busy.value = ""
}
</script>

<template>
	<div class="pref">
		<h3>リポジトリ</h3>
		<div>
			<p class="note">
				VCC または ALCOM を起動し、Avatance
				をリポジトリとして追加します。追加は初回のみ必要です。以後はショップごと、または商品ごとに切替可能です。
			</p>
			<div class="row">
				<UButton icon="i-lucide-link" variant="solid" @click="add()">VCC・ALCOM に追加</UButton
				><small v-if="view?.fetchedAt">VCC・ALCOM の最終取得: {{ time(view.fetchedAt) }}</small>
			</div>
		</div>
	</div>
	<div class="pref">
		<h3>
			ショップごとの設定<HelpTip
				text="「Packages 導入」はショップの登録済みの商品をまとめて VCC・ALCOM に表示します。今後追加する商品は対象外です。「分割」はショップを VCC・ALCOM で独立したリポジトリとして表示します。分割にはショップごとに VCC・ALCOM への追加が1回必要です。追加の完了までは Avatance のリポジトリに残ります。"
			/>
		</h3>
		<div>
			<p class="note">
				商品をまとめて Packages 導入の対象にし、購入の多いショップを独立したリポジトリに分割します。VCC・ALCOM
				からリポジトリを削除する場合は、先にここで分割を解除してください。
			</p>
			<UInput
				v-if="(view?.shops.length ?? 0) > 8"
				v-model="text"
				type="search"
				icon="i-lucide-search"
				placeholder="ショップを検索"
				aria-label="ショップを検索"
			/>
			<div v-if="owned.length" class="shops">
				<table v-columns="'alcom-shops'" class="list">
					<thead>
						<tr>
							<th data-grow>ショップ</th>
							<th data-width="110">Packages 導入</th>
							<th data-width="110">対象の商品</th>
							<th data-width="80">分割</th>
							<th data-width="230" />
						</tr>
					</thead>
					<tbody>
						<tr v-if="!text">
							<td>すべての商品</td>
							<td>
								<USwitch
									:model-value="linkedTotal === owned.length"
									:disabled="!!busy"
									aria-label="すべての商品の Packages 導入"
									@update:model-value="link($event as boolean)"
								/>
							</td>
							<td>{{ linkedTotal }} / {{ owned.length }}件</td>
							<td />
							<td />
						</tr>
						<tr v-for="s in shops" :key="s.shop">
							<td>{{ s.shop }}</td>
							<td>
								<USwitch
									:model-value="!!s.products && linked(s.shop) === s.products"
									:disabled="!!busy || !s.products"
									:aria-label="`${s.shop} の商品の Packages 導入`"
									@update:model-value="link($event as boolean, s.shop)"
								/>
							</td>
							<td>{{ linked(s.shop) }} / {{ s.products }}件</td>
							<td>
								<USwitch
									:model-value="s.enabled"
									:disabled="!!busy"
									:aria-label="`${s.shop} のリポジトリを分割`"
									@update:model-value="toggle(s, $event as boolean)"
								/>
							</td>
							<td>
								<div v-if="s.enabled" class="actions">
									<span
										class="state"
										:data-tone="s.registered ? 'ok' : 'warn'"
										:title="
											s.registered ? `VCC・ALCOM の最終取得: ${time(s.fetchedAt)}` : undefined
										"
										>{{ s.registered ? "追加済み" : "追加待ち" }}</span
									>
									<UButton v-if="!s.registered" icon="i-lucide-link" size="xs" @click="add(s.id!)"
										>VCC・ALCOM に追加</UButton
									>
								</div>
							</td>
						</tr>
					</tbody>
				</table>
				<p v-if="text && !shops.length" class="note">一致するショップがありません。</p>
			</div>
			<p v-else class="note">登録済みの商品がありません。</p>
		</div>
	</div>
	<div class="pref">
		<h3>
			ALCOM での表示<HelpTip
				text="ALCOM のパッケージ一覧での表示例です。「Packages 導入」が有効な商品の、確定済みのリリースが対象です。「追加待ち」のショップは追加が完了した後の状態で表示します。"
			/>
		</h3>
		<div>
			<div v-if="view?.packages.length" class="alcom-view">
				<header>
					<strong>パッケージ管理</strong>
					<label
						><UIcon name="i-lucide-search" /><input
							v-model="query"
							type="search"
							placeholder="入力して検索..."
							aria-label="表示例のパッケージを検索"
					/></label>
					<SelectField
						v-if="repositories.length > 2"
						v-model="repository"
						:items="repositories"
						class="w-56"
						aria-label="表示するリポジトリ"
					/>
				</header>
				<div class="alcom-table">
					<table>
						<thead>
							<tr>
								<th />
								<th>パッケージ</th>
								<th>インストール済み</th>
								<th>最新のバージョン</th>
								<th>ソース</th>
								<th />
							</tr>
						</thead>
						<tbody>
							<tr v-for="p in packages" :key="p.id">
								<td><i class="tick" aria-hidden="true" /></td>
								<td>
									<span :title="p.displayName">{{ p.displayName }}</span><small>{{ p.id }}</small>
								</td>
								<td>
									<span class="installed">なし<UIcon name="i-lucide-chevron-down" /></span>
								</td>
								<td>{{ p.version }}</td>
								<td :title="p.source">{{ p.source }}<small v-if="p.pending">追加待ち</small></td>
								<td><UIcon name="i-lucide-circle-plus" /></td>
							</tr>
						</tbody>
					</table>
					<p v-if="!packages.length" class="note">一致するパッケージがありません。</p>
				</div>
			</div>
			<p v-else class="note">
				表示する商品がありません。「ショップごとの設定」または商品の詳細で「Packages
				導入」を有効にしてください。
			</p>
		</div>
	</div>
</template>

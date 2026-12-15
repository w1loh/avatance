<script setup lang="ts">
import { computed, reactive } from "vue"
import Icon from "./Icon.vue"

const products = [
	{
		shop: "ショップA",
		name: "アバターA",
		id: "local.avatance.0cb2456187c07225",
		installed: "1.2.0",
		latest: "1.2.0",
	},
	{
		shop: "ショップC",
		name: "ロングコート",
		id: "local.avatance.3f9c81d24a7be605",
		installed: "1.0.2",
		latest: "1.1.0",
	},
	{
		shop: "ショップB",
		name: "セーラー服セット",
		id: "local.avatance.7fc510c8aee5fa72",
		installed: "",
		latest: "2.0.0",
	},
	{ shop: "ショップB", name: "夏祭りの浴衣", id: "local.avatance.489803d22e3efadf", installed: "", latest: "1.1.0" },
	{ shop: "ショップD", name: "ツインテール", id: "local.avatance.b61f07e9c3d8425a", installed: "", latest: "1.3.0" },
]
const shops = reactive(
	["ショップA", "ショップB", "ショップC", "ショップD"].map((name) => ({
		name,
		linked: true,
		split: name === "ショップB",
	})),
)
const all = computed(() => shops.every((s) => s.linked))
const linkAll = () => {
	const linked = !all.value
	for (const s of shops) s.linked = linked
}
const rows = computed(() =>
	products.flatMap((p) => {
		const { linked, split } = shops.find((s) => s.name === p.shop)!
		if (!linked && !p.installed) return []
		return [
			{
				...p,
				latest: linked ? p.latest : "なし",
				source: linked ? (split ? p.shop : "Avatance") : "なし",
				update: linked && !!p.installed && p.installed !== p.latest,
			},
		]
	}),
)
</script>

<template>
	<figure class="alcom-figure">
		<div class="link-pane">
			<div class="app">
				<div class="app-head"><strong>ショップごとの設定</strong><small>Avatance</small></div>
				<table>
					<thead>
						<tr>
							<th>ショップ</th>
							<th>Packages 導入</th>
							<th>分割</th>
						</tr>
					</thead>
					<tbody>
						<tr>
							<td>すべての商品</td>
							<td>
								<button
									type="button"
									role="switch"
									:aria-checked="all"
									aria-label="すべての商品の Packages 導入"
									@click="linkAll"
								/>
							</td>
							<td />
						</tr>
						<tr v-for="s in shops" :key="s.name">
							<td>{{ s.name }}</td>
							<td>
								<button
									type="button"
									role="switch"
									:aria-checked="s.linked"
									:aria-label="`${s.name} の Packages 導入`"
									@click="s.linked = !s.linked"
								/>
							</td>
							<td>
								<button
									type="button"
									role="switch"
									:aria-checked="s.split"
									:aria-label="`${s.name} を分割`"
									@click="s.split = !s.split"
								/>
							</td>
						</tr>
					</tbody>
				</table>
			</div>
		</div>
		<div class="alcom">
			<div class="alcom-head" aria-hidden="true">
				<strong>パッケージ管理</strong><Icon name="refresh" />
				<span class="alcom-search"><Icon name="search" />入力して検索...</span>
				<Icon name="more" /><span class="alcom-filter">パッケージフィルター</span>
			</div>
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
						<tr v-for="r in rows" :key="r.id" :class="{ absent: !r.installed }">
							<td><i class="tick" /></td>
							<td><strong>{{ r.shop }} | {{ r.name }}</strong><small>{{ r.id }}</small></td>
							<td>
								<span class="alcom-select">{{ r.installed || "なし" }}<Icon name="down" /></span>
							</td>
							<td>
								<span v-if="r.update" class="alcom-new"><Icon name="up" />{{ r.latest }}</span
								><template v-else>{{ r.latest }}</template>
							</td>
							<td>{{ r.source }}</td>
							<td><Icon :name="r.installed ? 'minus' : 'plus'" /><Icon name="more" /></td>
						</tr>
					</tbody>
				</table>
			</div>
		</div>
		<figcaption>模式図。スイッチの切替により ALCOM の一覧の変化を確認できます。</figcaption>
	</figure>
</template>

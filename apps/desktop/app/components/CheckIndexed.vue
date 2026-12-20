<script setup lang="ts">
import type { IndexSource, NameConflict } from "~~/shared/types"

defineProps<{ conflicts: NameConflict[]; updates: IndexSource[] }>()
const { product } = useSync()
const { selected } = useNav()
const { attempt } = useNotice()
</script>

<template>
	<p v-if="!conflicts.length && !updates.length" class="empty">
		新しいバージョンはありません。配布インデックスの商品は自動で確認しています。
	</p>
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
						<ProductCell :product="product(p.productId)" :name="p.name" :note="product(p.productId)?.shop"
							><button type="button" class="row-name">{{ p.name }}</button></ProductCell
						>
					</td>
					<td>{{ p.releases[0]!.version }}</td>
				</tr>
			</tbody>
		</table>
	</template>
</template>

<script setup lang="ts">
const { state, product } = useSync()
const { releaseRequest, batchHashes } = useRequests()
const { attempt } = useNotice()
const { deleteFiles } = useProductActions()
const { take } = useIntake()
const { ask } = useModals()
const inbox = computed(() => state.value!.inbox)
const { marked, marquee, markedIds, allMarked, mark, toggleAll } = useMarked(() => inbox.value.map((f) => f.hash))
const shown = useGradual(() => inbox.value)
async function exclude(id: string, name: string) {
	if (await ask(`「${name}」のファイルを未整理から除外し、今後のダウンロードも登録対象外とします。`, "除外"))
		await attempt(() => api("POST", `/products/${id}/ignore`), "今後の登録対象から除外しました。")
}
</script>

<template>
	<section class="page">
		<PageBar>
			<header class="page-head">
				<h2>未整理<small>{{ inbox.length }}</small></h2>
				<HelpTip
					text="追加後、まだ商品に登録していないファイルの一覧です。「リリースを作成」で商品とバージョンを指定すると、商品の一覧に移動します。"
				/><span class="spacer" />
				<FileButton accept=".zip,.unitypackage" @choose="take" />
			</header>
			<p class="note">
				リリースに未登録のファイルです。BOOTH
				からダウンロードした商品もリリースの作成まではここにのみ表示します。
			</p>
			<SideScroll v-if="inbox.length" class="bulk">
				<SelectAllCheck :state="allMarked" @toggle="toggleAll" />
				<UTooltip
					text="選択したファイルを同じ商品の同じバージョンとしてまとめます。本体と Materials が別ファイルの場合などに使用します。"
					><UButton
						icon="i-lucide-package-plus"
						variant="solid"
						:disabled="!marked.length"
						@click="releaseRequest = { hashes: marked }"
						>1つのリリースとして登録</UButton
					></UTooltip
				>
				<UTooltip
					text="選択したファイルをそれぞれ別の商品またはバージョンとして登録します。内容は次の画面で確認可能です。"
					><UButton icon="i-lucide-list-plus" :disabled="!marked.length" @click="batchHashes = marked"
						>個別に一括登録</UButton
					></UTooltip
				>
				<UButton icon="i-lucide-trash-2" :disabled="!marked.length" color="error" @click="deleteFiles(marked)"
					>削除</UButton
				>
			</SideScroll>
		</PageBar>
		<p v-if="!inbox.length" class="empty">未整理のファイルはありません。</p>
		<table v-else v-columns="'inbox'" class="list">
			<thead>
				<tr>
					<th data-width="28" />
					<th data-grow>ファイル</th>
					<th data-width="220">
						商品の候補<HelpTip text="ファイル名などから推定した結果です。登録時に変更可能です。" />
					</th>
					<th data-width="90">バージョン</th>
					<th data-width="80">大きさ</th>
					<th data-width="100">追加日</th>
					<th />
				</tr>
			</thead>
			<tbody>
				<tr
					v-for="f in shown"
					:key="f.hash"
					v-memo="[f, markedIds.has(f.hash), product(f.suggestion.productId)]"
					:data-mark="f.hash"
				>
					<td>
						<RowCheck :checked="markedIds.has(f.hash)" :label="`${f.name} を選択`" @change="mark(f.hash)" />
					</td>
					<td>
						{{ f.name }}
						<p v-if="f.inspection.error" class="problem">{{ f.inspection.error }}</p>
					</td>
					<td>
						<ProductCell
							:product="product(f.suggestion.productId)"
							:name="product(f.suggestion.productId)?.name ?? `新規: ${f.suggestion.name}`"
							:note="
								[product(f.suggestion.productId)?.shop, shortList(f.suggestion.avatars)]
									.filter(Boolean)
									.join(' / ')
							"
						/>
					</td>
					<td>{{ f.suggestion.version }}</td>
					<td>{{ formatSize(f.size) }}</td>
					<td>{{ formatDate(f.createdAt) }}</td>
					<td>
						<div class="actions end">
							<UTooltip
								v-if="product(f.suggestion.productId)?.pending"
								text="この商品のファイルを未整理から除外し、今後ダウンロードを検知しても登録しません。VRChat 以外の商品などに使用します。"
								><UButton
									icon="i-lucide-ban"
									@click="exclude(f.suggestion.productId!, product(f.suggestion.productId)!.name)"
									>除外</UButton
								></UTooltip
							><UButton icon="i-lucide-package-plus" @click="releaseRequest = { hashes: [f.hash] }"
								>リリースを作成</UButton
							>
						</div>
					</td>
				</tr>
			</tbody>
		</table>
		<MarqueeBox :marquee="marquee" />
	</section>
</template>

<script setup lang="ts">
const { state } = useSync()
const { releaseRequest, batchHashes } = useRequests()
const { deleteFiles } = useProductActions()
const { take } = useIntake()
const inbox = computed(() => state.value!.inbox)
const { marked, marquee, markedIds, allMarked, mark, toggleAll } = useMarked(() => inbox.value.map((f) => f.hash))
const { marks } = useReveal()
watch(
	marks,
	(hashes) => {
		if (!hashes.length) return
		marked.value = hashes
		marks.value = []
	},
	{ immediate: true },
)
const shown = useGradual(() => inbox.value)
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
		<InboxMenu v-else v-slot="{ pick }" :files="inbox" :marked="marked">
			<table v-columns="'inbox'" class="list" @contextmenu.capture="pick">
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
					<InboxRow
						v-for="f in shown"
						:key="f.hash"
						:file="f"
						:marked="markedIds.has(f.hash)"
						@mark="mark(f.hash)"
					/>
				</tbody>
			</table>
		</InboxMenu>
		<MarqueeBox :marquee="marquee" />
	</section>
</template>

<script setup lang="ts">
import type { ContextMenuItem } from "@nuxt/ui"

const props = defineProps<{ marked: string[]; trashed: boolean }>()
const { product } = useSync()
const { selected } = useNav()
const { attempt } = useNotice()
const { restore, hide, trash, purge } = useProductActions()
const targets = shallowRef<string[]>([])
const { sets, links, moves, kinds, naming, createSet } = useProductMenus(() => targets.value)

function items(id: string): ContextMenuItem[][] {
	const ids = markedOr(id, props.marked)
	targets.value = ids
	const one = ids.length === 1 ? product(id) : undefined
	const head: ContextMenuItem[] = one
		? [
				{ label: "詳細を表示", icon: "i-lucide-panel-right", onSelect: () => (selected.value = id) },
				...(one.url
					? [
							{
								label: "商品ページを開く",
								icon: "i-lucide-external-link",
								onSelect: () => attempt(() => api("POST", `/products/${id}/open`)),
							},
						]
					: []),
			]
		: [{ type: "label", label: `${ids.length}件を選択中` }]
	if (props.trashed)
		return [
			head,
			[
				{ label: "復元", icon: "i-lucide-undo-2", onSelect: () => restore(ids) },
				{ label: "完全に削除", icon: "i-lucide-trash-2", color: "error", onSelect: () => purge(ids) },
			],
		]
	return [
		head,
		[
			{ label: "フォルダに移動", icon: "i-lucide-folder-input", children: moves.value },
			{ label: "種類を変更", icon: "i-lucide-shapes", children: kinds.value },
			{ label: "セットに追加", icon: "i-lucide-layers", children: sets.value },
			{ label: "Packages 導入", icon: "i-lucide-link", children: links },
		],
		[
			{ label: "非表示にする", icon: "i-lucide-eye-off", onSelect: () => hide(ids) },
			{ label: "ゴミ箱へ", icon: "i-lucide-trash-2", color: "error", onSelect: () => trash(ids) },
		],
	]
}
</script>

<template>
	<ListMenu v-slot="{ pick }" :items="items"><slot :pick="pick" /></ListMenu>
	<NameModal v-if="naming" title="新しいセット" @save="createSet" @close="naming = false" />
</template>

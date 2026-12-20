<script setup lang="ts">
import type { ContextMenuItem } from "@nuxt/ui"
import type { InboxFile } from "~~/shared/types"

const props = defineProps<{ files: InboxFile[]; marked: string[] }>()
const { releaseRequest, batchHashes } = useRequests()
const { deleteFiles, exclude } = useProductActions()

function items(hash: string): ContextMenuItem[][] {
	const file = props.files.find((f) => f.hash === hash)
	if (!file) return []
	const hashes = props.marked.includes(hash) && props.marked.length > 1 ? [...props.marked] : [hash]
	const booth = hashes.length === 1 ? file.suggestion.booth : null
	return [
		hashes.length === 1
			? [
					{
						label: "リリースを作成",
						icon: "i-lucide-package-plus",
						onSelect: () => (releaseRequest.value = { hashes }),
					},
				]
			: [
					{ type: "label", label: `${hashes.length}件を選択中` },
					{
						label: "1つのリリースとして登録",
						icon: "i-lucide-package-plus",
						onSelect: () => (releaseRequest.value = { hashes }),
					},
					{
						label: "個別に一括登録",
						icon: "i-lucide-list-plus",
						onSelect: () => (batchHashes.value = hashes),
					},
				],
		[
			...(booth
				? [
						{
							label: "今後の登録対象から除外",
							icon: "i-lucide-ban",
							onSelect: () => exclude(booth.itemId, file.suggestion.name),
						},
					]
				: []),
			{ label: "削除", icon: "i-lucide-trash-2", color: "error", onSelect: () => deleteFiles(hashes) },
		],
	]
}
</script>

<template>
	<ListMenu v-slot="{ pick }" :items="items"><slot :pick="pick" /></ListMenu>
</template>

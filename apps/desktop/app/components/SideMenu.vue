<script setup lang="ts">
import type { ContextMenuItem } from "@nuxt/ui"
import { FAVORITES, type Avatar, type Definition, type Folder } from "~~/shared/types"

const emit = defineEmits<{ edit: [folder: Omit<Folder, "id"> & { id?: string }]; remove: [folder: Folder] }>()
const { state } = useSync()
const { go, openSet } = useNav()
const { filters, toggle } = useFilters()
const sets = useSets()
const { renameLabel, removeLabel, saveAvatar, removeAvatar } = useLabels()
type Renaming = { title: string; name: string; save: (name: string) => Promise<boolean> }
const renaming = shallowRef<Renaming | null>(null)

function folderItems(folder: Folder): ContextMenuItem[][] {
	return [
		[
			{ label: "開く", icon: "i-lucide-arrow-right", onSelect: () => go("all", folder.id) },
			{ label: "編集", icon: "i-lucide-pencil", onSelect: () => emit("edit", { ...folder }) },
			{
				label: "フォルダを追加",
				icon: "i-lucide-folder-plus",
				onSelect: () => emit("edit", { name: "", parentId: folder.id, icon: "folder" }),
			},
		],
		folder.id === FAVORITES
			? []
			: [
					{
						label: "フォルダを削除",
						icon: "i-lucide-trash-2",
						color: "error",
						onSelect: () => emit("remove", folder),
					},
				],
	]
}
function setItems(id: string, name: string): ContextMenuItem[][] {
	return [
		[
			{ label: "開く", icon: "i-lucide-arrow-right", onSelect: () => openSet(id) },
			{
				label: "名前を変更",
				icon: "i-lucide-pencil",
				onSelect: () =>
					(renaming.value = { title: "セットの名前を変更", name, save: (next) => sets.rename(id, next) }),
			},
		],
		[{ label: "セットを削除", icon: "i-lucide-trash-2", color: "error", onSelect: () => sets.remove(id, name) }],
	]
}
function facetItems(facet: "avatars" | "tags", name: string): ContextMenuItem[][] {
	const filtered = filters[facet].includes(name)
	const narrow: ContextMenuItem = {
		label: filtered ? "絞り込みを解除" : "絞り込む",
		icon: filtered ? "i-lucide-funnel-x" : "i-lucide-funnel",
		onSelect: () => {
			toggle(facet, name)
			go("all")
		},
	}
	const rename = (title: string, save: Renaming["save"]): ContextMenuItem => ({
		label: "名前を変更",
		icon: "i-lucide-pencil",
		onSelect: () => (renaming.value = { title, name, save }),
	})
	if (facet === "tags") {
		const tag = state.value!.tags.find((t) => t.name === name) as Definition | undefined
		if (!tag) return [[narrow]]
		return [
			[narrow, rename("タグの名前を変更", (next) => renameLabel("tags", tag, next))],
			[
				{
					label: "タグを削除",
					icon: "i-lucide-trash-2",
					color: "error",
					onSelect: () => removeLabel("tags", "タグ", tag),
				},
			],
		]
	}
	const avatar = state.value!.avatars.find((a) => a.name === name) as Avatar | undefined
	if (!avatar) return [[narrow]]
	return [
		[narrow, rename("アバターの名前を変更", (next) => saveAvatar(avatar, next, avatar.aliases))],
		[{ label: "辞書から削除", icon: "i-lucide-trash-2", color: "error", onSelect: () => removeAvatar(avatar) }],
	]
}
function items(key: string): ContextMenuItem[][] {
	const at = key.indexOf(":")
	const [kind, value] = [key.slice(0, at), key.slice(at + 1)]
	if (kind === "folder") {
		const folder = state.value!.folders.find((f) => f.id === value)
		return folder ? folderItems(folder) : []
	}
	if (kind === "set") {
		const set = state.value!.sets.find((s) => s.id === value)
		return set ? setItems(set.id, set.name) : []
	}
	return kind === "avatars" || kind === "tags" ? facetItems(kind, value) : []
}
async function save(name: string) {
	if (await renaming.value!.save(name)) renaming.value = null
}
</script>

<template>
	<ListMenu v-slot="{ pick }" :items="items"><slot :pick="pick" /></ListMenu>
	<NameModal v-if="renaming" :title="renaming.title" :name="renaming.name" @save="save" @close="renaming = null" />
</template>

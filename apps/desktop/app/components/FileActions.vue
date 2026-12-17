<script setup lang="ts">
import type { DropdownMenuItem } from "@nuxt/ui"
import { IMPORTABLE } from "~~/shared/types"
import type { FileAction, FileNode } from "~/composables/useFileTree"

const props = defineProps<{ node: FileNode; folder: string; busy: string }>()
const emit = defineEmits<{ act: [action: FileAction] }>()
const { toast } = useNotice()

const external = computed(() => props.node.pack === null)
const info = computed(
	() =>
		props.node.source !== undefined &&
		props.node.file.inspection.unityPackages.some((p) => p.path === props.node.source),
)
const isZip = computed(() => isRootNode(props.node) && props.node.file.inspection.type === "zip")
const importable = computed(() => !props.node.nested && IMPORTABLE.test(props.node.name))
const copyLabel = computed(() => (isRootNode(props.node) ? "名前をコピー" : "パスをコピー"))

function save() {
	const link = document.createElement("a")
	link.href = `/api/files/${props.node.file.hash}/raw?path=${encodeURIComponent(props.node.path)}`
	link.download = ""
	link.click()
}
async function copy() {
	try {
		await navigator.clipboard.writeText(props.node.path || props.node.name)
		toast("コピーしました。")
	} catch {
		toast("コピーできません。文字を選択してコピーしてください。", true)
	}
}

const items = computed(() => {
	const { node, busy } = props
	const action = (act: FileAction, label: string, icon: string, description: string): DropdownMenuItem => ({
		label,
		icon,
		description,
		loading: busy === act,
		disabled: !!busy,
		onSelect: () => emit("act", act),
	})
	const list: DropdownMenuItem[] = []
	if (importable.value)
		list.push(
			action(
				"import",
				"このファイルを Unity に導入",
				"i-lucide-cuboid",
				external.value
					? `Unity で開いているプロジェクトの「Assets/Avatance/${props.folder}」に導入します。`
					: "unitypackage で指定された場所に導入します。参照先の素材は含まれません。",
			),
		)
	else if (!external.value)
		list.push({ type: "label", label: "unitypackage の内部のファイルです。この形式の個別の導入には非対応です。" })
	if (external.value) {
		if (info.value)
			list.push(
				action(
					"unity",
					"Unity に導入",
					"i-lucide-cuboid",
					"Unity で開いているプロジェクトに通常の unitypackage として導入します。VCC・ALCOM での管理対象にはなりません。",
				),
			)
		if (isOpenable(node))
			list.push(
				action(
					"open",
					"開く",
					"i-lucide-external-link",
					"Windows で設定したアプリで複製したファイルを開きます。編集内容は元のファイルに反映されません。",
				),
			)
		if (node.nested || isZip.value)
			list.push(
				action(
					"expand",
					isZip.value ? "展開して Explorer で開く" : "Explorer で開く",
					"i-lucide-folder-open",
					"展開した複製を Explorer で開きます。複製はアプリの次回起動時に削除します。",
				),
			)
		if (!node.nested) {
			list.push(
				action(
					"reveal",
					"Explorer で表示",
					"i-lucide-folder-search",
					"複製したファイルを Explorer で選択します。複製はアプリの次回起動時に削除します。",
				),
				{
					label: "書き出し",
					icon: "i-lucide-download",
					description: "ダウンロードフォルダなどに保存します。",
					onSelect: save,
				},
			)
		}
	}
	list.push({ label: copyLabel.value, icon: "i-lucide-copy", onSelect: copy })
	return list
})
</script>

<template>
	<UDropdownMenu :items="items" :content="{ align: 'end' }" :ui="{ content: 'w-80' }">
		<UButton size="xs" icon="i-lucide-ellipsis" trailing-icon="i-lucide-chevron-down" :loading="!!busy"
			>操作</UButton
		>
	</UDropdownMenu>
</template>

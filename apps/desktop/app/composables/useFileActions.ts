import type { DropdownMenuItem } from "@nuxt/ui"
import { IMPORTABLE } from "~~/shared/types"
import type { FileAction, FileNode } from "~/composables/useFileTree"

export function useFileActions(
	source: () => { node: FileNode | null | undefined; folder: string; busy: string },
	act: (action: FileAction) => void,
) {
	const { toast } = useNotice()
	const copyText = useCopy()

	return computed((): DropdownMenuItem[] => {
		const { node, folder, busy } = source()
		if (!node) return []
		const external = node.pack === null
		const info = node.source !== undefined && node.file.inspection.unityPackages.some((p) => p.path === node.source)
		const isZip = isRootNode(node) && node.file.inspection.type === "zip"
		const importable = !node.nested && IMPORTABLE.test(node.name)
		const save = () => {
			const link = document.createElement("a")
			link.href = `/api/files/${node.file.hash}/raw?path=${encodeURIComponent(node.path)}`
			link.download = ""
			link.click()
		}
		const copy = async () => {
			if (await copyText(node.path || node.name)) toast("コピーしました。")
		}
		const action = (key: FileAction, label: string, icon: string, description: string): DropdownMenuItem => ({
			label,
			icon,
			description,
			disabled: !!busy,
			onSelect: () => act(key),
		})
		const list: DropdownMenuItem[] = []
		if (importable)
			list.push(
				action(
					"import",
					"このファイルを Unity に導入",
					"i-lucide-cuboid",
					external
						? `Unity で開いているプロジェクトの「Assets/Avatance/${folder}」に導入します。`
						: "unitypackage で指定された場所に導入します。参照先の素材は含まれません。",
				),
			)
		else if (!external)
			list.push({
				type: "label",
				label: "unitypackage の内部のファイルです。この形式の個別の導入には非対応です。",
			})
		if (external) {
			if (info)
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
			if (node.nested || isZip)
				list.push(
					action(
						"expand",
						isZip ? "展開して Explorer で開く" : "Explorer で開く",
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
		list.push({ label: isRootNode(node) ? "名前をコピー" : "パスをコピー", icon: "i-lucide-copy", onSelect: copy })
		return list
	})
}

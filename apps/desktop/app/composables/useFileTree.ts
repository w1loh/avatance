import { OPENABLE, type ReleaseFile } from "~~/shared/types"

interface Entry {
	path: string
	size: number | null
}
export interface FileNode {
	key: string
	name: string
	path: string
	icon: string
	size: number | null
	file: ReleaseFile
	pack: string | null
	nested?: FileNode[]
	source?: string
}
export type FileAction = "open" | "reveal" | "expand" | "unity" | "import"
export interface FileRow {
	node: FileNode
	depth: number
}

const ICONS: [RegExp, string][] = [
	[/\.zip$/i, "i-lucide-file-archive"],
	[/\.unitypackage$/i, "i-lucide-package"],
	[/\.(txt|md|pdf|html?|json)$/i, "i-lucide-file-text"],
	[/\.(png|jpe?g|tga|psd|clip|webp|gif|bmp|exr|hdr|tiff?)$/i, "i-lucide-file-image"],
	[/\.(cs|dll|asmdef|asmref|shader|hlsl|cginc)$/i, "i-lucide-file-code"],
	[/\.(anim|controller)$/i, "i-lucide-person-standing"],
	[/\.(fbx|omochi|blend\d?|obj|prefab|vrm|unity)$/i, "i-lucide-file-box"],
]
const iconOf = (name: string) => ICONS.find(([pattern]) => pattern.test(name))?.[1] ?? "i-lucide-file"

export const isRootNode = (node: FileNode) => node.key === node.file.hash
export const isOpenable = (node: FileNode) => node.pack === null && !node.nested && OPENABLE.test(node.name)
export const isExpandable = (node: FileNode) =>
	!!node.nested || node.source !== undefined || (isRootNode(node) && node.file.inspection.type === "zip")

function tree(entries: Entry[], parent: string, file: ReleaseFile, pack: string | null): FileNode[] {
	const top: FileNode[] = []
	const folders = new Map<string, FileNode>()
	const level = (path: string): FileNode[] => {
		if (!path) return top
		let folder = folders.get(path)
		if (!folder) {
			const cut = path.lastIndexOf("/")
			folder = {
				key: `${parent}/${path}`,
				name: path.slice(cut + 1),
				path,
				icon: "i-lucide-folder",
				size: null,
				file,
				pack,
				nested: [],
			}
			folders.set(path, folder)
			level(path.slice(0, Math.max(cut, 0))).push(folder)
		}
		return folder.nested!
	}
	for (const { path } of entries) level(path.slice(0, Math.max(path.lastIndexOf("/"), 0)))
	for (const { path, size } of entries) {
		if (folders.has(path)) continue
		const cut = path.lastIndexOf("/")
		const source = pack === null && file.inspection.unityPackages.some((p) => p.path === path) ? path : undefined
		level(path.slice(0, Math.max(cut, 0))).push({
			key: `${parent}/${path}`,
			name: path.slice(cut + 1),
			path,
			icon: iconOf(path),
			size,
			file,
			pack,
			source,
		})
	}
	const sort = (nodes: FileNode[]) => {
		nodes.sort(
			(a, b) => Number(!a.nested) - Number(!b.nested) || a.name.localeCompare(b.name, "ja", { numeric: true }),
		)
		for (const node of nodes) if (node.nested) sort(node.nested)
	}
	sort(top)
	return markRaw(top)
}

export function useFileTree(files: () => ReleaseFile[]) {
	const { tryRead } = useNotice()
	const loaded = shallowReactive(new Map<string, FileNode[]>())
	const open = shallowReactive(new Set<string>())
	const loading = shallowReactive(new Set<string>())
	const current = ref("")

	const roots = computed<FileNode[]>(() =>
		markRaw(
			files().map((file) => ({
				key: file.hash,
				name: file.name,
				path: "",
				icon: iconOf(file.name),
				size: file.size,
				file,
				pack: null,
				source: file.inspection.type === "unitypackage" ? "" : undefined,
			})),
		),
	)
	const rows = computed(() => {
		const found: FileRow[] = []
		const visit = (nodes: FileNode[], depth: number) => {
			for (const node of nodes) {
				found.push({ node, depth })
				if (open.has(node.key)) visit(node.nested ?? loaded.get(node.key) ?? [], depth + 1)
			}
		}
		visit(roots.value, 0)
		return found
	})
	const selected = computed(() => rows.value.find((row) => row.node.key === current.value)?.node)

	async function toggle(node: FileNode, next = !open.has(node.key)) {
		if (!isExpandable(node)) return
		if (!next) return void open.delete(node.key)
		if (!node.nested && !loaded.has(node.key)) {
			if (loading.has(node.key)) return
			loading.add(node.key)
			const query = node.source === undefined ? "" : `?package=${encodeURIComponent(node.source)}`
			const entries = await tryRead(() => api<Entry[]>("GET", `/files/${node.file.hash}/tree${query}`))
			loading.delete(node.key)
			if (!entries.ok) return
			loaded.set(node.key, tree(entries.value, node.key, node.file, node.source ?? null))
		}
		open.add(node.key)
	}

	function move(event: KeyboardEvent, activate: (node: FileNode) => void): boolean {
		const list = rows.value
		const at = list.findIndex((row) => row.node.key === current.value)
		const row = list[at]
		let next = at
		if (event.key === "ArrowDown") next = Math.min(at + 1, list.length - 1)
		else if (event.key === "ArrowUp") next = Math.max(at - 1, 0)
		else if (event.key === "Home") next = 0
		else if (event.key === "End") next = list.length - 1
		else if (event.key === "ArrowRight" && row) {
			if (open.has(row.node.key)) next = Math.min(at + 1, list.length - 1)
			else void toggle(row.node, true)
		} else if (event.key === "ArrowLeft" && row) {
			if (open.has(row.node.key)) void toggle(row.node, false)
			else
				next = Math.max(
					list.findLastIndex((r, i) => i < at && r.depth < row.depth),
					0,
				)
		} else if (event.key === "Enter" && row) {
			if (isExpandable(row.node)) void toggle(row.node)
			else activate(row.node)
		} else return false
		event.preventDefault()
		current.value = list[next]!.node.key
		return true
	}

	async function start() {
		current.value = roots.value[0]?.key ?? ""
		await Promise.all(
			roots.value.filter((node) => node.file.inspection.type === "zip").map((node) => toggle(node, true)),
		)
		for (const root of roots.value) {
			let nodes = loaded.get(root.key)
			while (nodes?.length === 1 && nodes[0]!.nested) {
				open.add(nodes[0]!.key)
				nodes = nodes[0]!.nested
			}
		}
	}

	return { rows, open, loading, current, selected, toggle, move, start }
}

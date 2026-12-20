import type { SetItem } from "~~/shared/types"

export function useSets() {
	const { attempt, toast } = useNotice()
	const { openSet, view, setId, go } = useNav()

	async function create(name: string, items: SetItem[], open = true) {
		const result = await attempt(() => api<{ id: string }>("POST", "/sets", { name, items }))
		if (!result.ok) return false
		toast(`セット「${name}」を作成しました。`)
		if (open) openSet(result.value.id)
		return true
	}
	async function add(id: string, name: string, items: SetItem[]) {
		const result = await attempt(() => api<{ added: number }>("POST", `/sets/${id}/items`, { items }))
		if (result.ok)
			toast(
				result.value.added
					? `「${name}」に${result.value.added}件追加しました。`
					: `すでに「${name}」にあります。`,
			)
		return result.ok
	}
	const latest = (productIds: string[]): SetItem[] =>
		productIds.map((productId) => ({ productId, releaseId: null, entries: [] }))

	const rename = async (id: string, name: string) => (await attempt(() => api("PATCH", `/sets/${id}`, { name }))).ok
	async function remove(id: string, name: string) {
		if (!(await useModals().ask(`セット「${name}」を削除します。商品は維持されます。`, "削除"))) return
		if ((await attempt(() => api("DELETE", `/sets/${id}`))).ok && view.value === "set" && setId.value === id)
			go("all")
	}

	return { create, add, latest, rename, remove }
}

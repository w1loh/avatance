import type { SetItem } from "~~/shared/types"

export function useSets() {
	const { attempt, toast } = useNotice()
	const { openSet } = useNav()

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

	return { create, add, latest }
}

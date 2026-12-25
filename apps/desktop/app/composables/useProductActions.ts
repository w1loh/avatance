async function check(ids: string[], open: boolean) {
	return useNotice().attempt(
		() => api("POST", "/products/check", { ids, open }),
		open
			? `${ids.length}件の商品ページを表示し、確認日を記録しました。`
			: `${ids.length}件の確認日を記録しました。`,
	)
}

function organize(ids: string[], change: Record<string, unknown>, done: string) {
	return useNotice().attempt(() => api("POST", "/products/bulk", { ids, ...change }), done)
}

const restore = (ids: string[]) => organize(ids, { trash: false }, "復元しました。")

async function trash(ids: string[]) {
	const { attempt, toast } = useNotice()
	const { selected } = useNav()
	if (!(await attempt(() => api("POST", "/products/bulk", { ids, trash: true }))).ok) return
	if (ids.includes(selected.value ?? "")) selected.value = null
	toast(`${ids.length}件をゴミ箱へ移動しました。`, false, { label: "元に戻す", run: () => restore(ids) })
}

const show = (ids: string[]) => organize(ids, { hidden: false }, "表示を再開しました。")

async function hide(ids: string[]) {
	const { attempt, toast } = useNotice()
	const { selected } = useNav()
	if (!(await attempt(() => api("POST", "/products/bulk", { ids, hidden: true }))).ok) return
	if (ids.includes(selected.value ?? "")) selected.value = null
	toast(`${ids.length}件を非表示にしました。`, false, { label: "元に戻す", run: () => show(ids) })
}

async function removeEach(paths: string[], done: string): Promise<boolean> {
	const { toast } = useNotice()
	let failed = 0
	for (const path of paths) {
		try {
			await api("DELETE", path)
		} catch (error) {
			if (++failed <= 3) toast((error as Error).message, true)
		}
	}
	await useSync().sync()
	if (!failed) toast(done)
	return !failed
}

async function purge(ids: string[]) {
	const text =
		ids.length === 1
			? "この商品を完全に削除します。保存済みのファイルも削除され、復元は不可能です。"
			: `${ids.length}件を完全に削除します。保存済みのファイルも削除され、復元は不可能です。`
	if (!(await useModals().ask(text, "完全に削除"))) return false
	const done = await removeEach(
		ids.map((id) => `/products/${id}`),
		"完全に削除しました。",
	)
	const { selected } = useNav()
	if (ids.includes(selected.value ?? "")) selected.value = null
	return done
}

async function deleteFiles(hashes: string[]) {
	if (!(await useModals().ask(`${hashes.length}件をアプリから削除します。復元は不可能です。`, "削除"))) return false
	return removeEach(
		hashes.map((hash) => `/files/${hash}`),
		"削除しました。",
	)
}

async function exclude(itemId: string, name: string) {
	if (!(await useModals().ask(`「${name}」を除外し、今後のダウンロードも登録対象外とします。`, "除外"))) return false
	return (await useNotice().attempt(() => api("POST", `/booth/${itemId}/ignore`), "今後の登録対象から除外しました。"))
		.ok
}

const include = (itemId: string) =>
	useNotice().attempt(() => api("DELETE", `/booth/${itemId}/ignore`), "除外を解除しました。")

const linkedAvatars = (productId: string) =>
	useSync()
		.state.value!.avatars.filter((a) => a.productId === productId)
		.map((a) => a.name)

async function linkAvatars(productId: string, names: string[]) {
	const linked = linkedAvatars(productId)
	for (const name of names.filter((n) => !linked.includes(n))) await api("POST", "/avatar-links", { name, productId })
	for (const name of linked.filter((n) => !names.includes(n)))
		await api("POST", "/avatar-links", { name, productId: null })
}

export const useProductActions = () => ({
	check,
	organize,
	restore,
	hide,
	show,
	trash,
	purge,
	deleteFiles,
	exclude,
	include,
	linkedAvatars,
	linkAvatars,
})

async function openUnity(id: string) {
	const { attempt, toast } = useNotice()
	const result = await attempt(() => api<{ version: string }>("POST", `/projects/${id}/unity`))
	if (result.ok) toast(`Unity ${result.value.version} を起動しています。`)
	return result.ok
}

const setFavorite = (id: string, favorite: boolean) =>
	useNotice().attempt(() => api("PATCH", `/projects/${id}`, { favorite }))

const setCover = (id: string, image: string | null) =>
	useNotice().attempt(() => api("POST", `/projects/${id}/cover`, { image }))

async function setMistaken(id: string, item: { packageId: string; name: string }, on: boolean) {
	const { attempt, toast } = useNotice()
	const result = await attempt(() => api("POST", `/projects/${id}/mistaken`, { package: item.packageId, on }))
	if (result.ok && on)
		toast(`「${item.name}」を誤判定として外しました。`, false, {
			label: "元に戻す",
			run: () => setMistaken(id, item, false),
		})
}

const creditItem = (project: { scannedAt: string | null }, open: () => void) => ({
	label: "クレジットを作成",
	icon: "i-lucide-scroll-text",
	disabled: !project.scannedAt,
	onSelect: open,
})

export const useProjectActions = () => ({ openUnity, setFavorite, setCover, setMistaken, creditItem })

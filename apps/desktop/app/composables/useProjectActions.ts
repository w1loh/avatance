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

const creditItem = (project: { scannedAt: string | null }, open: () => void) => ({
	label: "クレジットを作成",
	icon: "i-lucide-scroll-text",
	disabled: !project.scannedAt,
	onSelect: open,
})

export const useProjectActions = () => ({ openUnity, setFavorite, setCover, creditItem })

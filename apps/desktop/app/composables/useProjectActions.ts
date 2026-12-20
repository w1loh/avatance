async function openUnity(id: string) {
	const { attempt, toast } = useNotice()
	const result = await attempt(() => api<{ version: string }>("POST", `/projects/${id}/unity`))
	if (result.ok) toast(`Unity ${result.value.version} を起動しています。`)
	return result.ok
}

const setFavorite = (id: string, favorite: boolean) =>
	useNotice().attempt(() => api("PATCH", `/projects/${id}`, { favorite }))

export const useProjectActions = () => ({ openUnity, setFavorite })

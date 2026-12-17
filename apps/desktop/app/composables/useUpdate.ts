import type { UpdateInfo } from "~~/shared/types"

const info = ref<UpdateInfo | null>(null)
const checking = ref(false)
let started = false

export function useUpdate() {
	const { toast, tryRead, attempt } = useNotice()

	async function check() {
		checking.value = true
		const result = await tryRead(() => api<UpdateInfo>("GET", "/update?force=1"))
		if (result.ok) info.value = result.value
		checking.value = false
	}
	async function startup() {
		if (started) return
		started = true
		info.value = await api<UpdateInfo>("GET", "/update").catch(() => null)
		if (info.value?.newer)
			toast(`新しいバージョン ${info.value.latest} があります。設定の About から入手できます。`)
	}
	const open = () => attempt(() => api("POST", "/update/open"))

	return { info, checking, check, startup, open }
}

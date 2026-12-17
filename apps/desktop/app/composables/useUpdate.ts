import type { UpdateInfo } from "~~/shared/types"

const info = ref<UpdateInfo | null>(null)
const checking = ref(false)
let started = false
let manual = false

export function useUpdate() {
	const { toast, tryRead, attempt } = useNotice()
	const open = () => attempt(() => api("POST", "/update/open"))

	async function check() {
		manual = true
		checking.value = true
		const result = await tryRead(() => api<UpdateInfo>("GET", "/update?force=1"))
		if (result.ok) info.value = result.value
		checking.value = false
	}
	async function startup() {
		if (started) return
		started = true
		const result = await api<UpdateInfo>("GET", "/update").catch(() => null)
		if (manual || !result) return
		info.value = result
		if (result.newer)
			toast(`新しいバージョン ${result.latest} があります。`, false, {
				label: "ダウンロードページを開く",
				run: open,
			})
	}

	return { info, checking, check, startup, open }
}

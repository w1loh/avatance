import type { UpdateInfo } from "~~/shared/types"

const info = ref<UpdateInfo | null>(null)
const checking = ref(false)
const installing = ref(false)
let started = false
let manual = false

export function useUpdate() {
	const { toast, tryRead, attempt } = useNotice()
	const open = () => attempt(() => api("POST", "/update/open"))

	async function install() {
		if (installing.value) return
		const run = invokeApp<void>("install_update")
		if (!run) return open()
		installing.value = true
		toast(
			"新しいバージョンをダウンロードしています。Windows の確認画面で許可すると、インストール後に Avatance を再起動します。",
		)
		try {
			await run
		} catch (error) {
			toast(typeof error === "string" ? error : "更新できません。", true, {
				label: "ダウンロードページを開く",
				run: open,
			})
		} finally {
			installing.value = false
		}
	}
	async function check() {
		if (checking.value) return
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
			toast(`新しいバージョン ${result.latest} があります。`, false, { label: "更新する", run: install })
	}

	return { info, checking, installing, check, startup, install }
}

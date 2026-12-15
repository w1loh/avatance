import type { Release } from "~~/shared/types"

async function removeRelease(release: Release) {
	const permanent = release.state === "draft" || !!release.deletedAt
	if (
		permanent &&
		!(await useModals().ask(
			release.state === "draft"
				? "この下書きを削除します。ファイルは未整理に移動します。"
				: "このリリースを完全に削除します。ファイルは未整理に移動します。",
			"削除",
		))
	)
		return
	await useNotice().attempt(
		() => api("DELETE", `/releases/${release.id}`),
		permanent ? "削除しました。" : "ゴミ箱へ移動しました。",
	)
}

const restoreRelease = (release: Release) => useNotice().attempt(() => api("POST", `/releases/${release.id}/restore`))

export const useReleaseActions = () => ({ removeRelease, restoreRelease })

import type { PackageNeed, ProjectItem } from "~~/shared/types"
import type { InstallRequest } from "~/types"

const METHODS = { packages: "Packages 導入", assets: "Assets 導入", "assets-only": "Assets 導入" } as const

export const recommendedMethod = (item: ProjectItem) => (item.placement ? METHODS[item.placement] : "")

export const differsFromSeller = (item: ProjectItem) =>
	!!item.placement && !item.duplicate && (item.placement === "packages") !== (item.place === "packages")

export const needText = (need: PackageNeed) =>
	`${need.label} ${need.range} が必要（${need.version ? `導入済み ${need.version}` : "未導入"}）`

export function itemRemarks(item: ProjectItem): string[] {
	if (item.place === "packages") return item.migrated ? ["移行前のパッケージ"] : []
	return [
		item.migrated ? "移行前の素材" : "",
		item.unowned ? "手持ちにないバージョン" : "",
		item.state === "partial"
			? `一部のみ（${item.present} / ${item.total}件）`
			: item.present < item.total
				? `不足 ${item.total - item.present}件`
				: "",
		item.mismatch ? "手持ちのバージョンと不一致" : "",
		item.mixed ? `別のバージョン ${item.mixed}件` : "",
		item.changed ? `変更 ${item.changed}件` : "",
	].filter(Boolean)
}

export const isCopyable = (item: ProjectItem) =>
	item.place === "assets" && !item.migrated && !item.unowned && item.releaseIds.length > 0
export const isReinstallable = (item: ProjectItem) => isCopyable(item) && !item.duplicate
export const isUpdatable = (item: ProjectItem) =>
	item.place === "assets" && !!item.newer && !item.migrated && !item.duplicate

export const needsCare = (item: ProjectItem) =>
	!!item.newer ||
	item.needs.length > 0 ||
	item.duplicate ||
	item.migrated ||
	(item.place === "assets" && item.present < item.total)

export function copyRequest(items: ProjectItem[]): InstallRequest {
	const picked = items.filter(isCopyable)
	const ids = new Set(picked.map((i) => i.productId))
	const reason = (i: ProjectItem) =>
		i.place === "packages" ? "Packages" : i.unowned ? "手持ちにないバージョン" : "移行前の素材"
	return {
		productIds: [...ids],
		releases: Object.fromEntries(
			picked.map((i) => [i.productId, { releaseId: i.releaseIds[0]!, entries: i.entries }]),
		),
		skipped: [...new Set(items.filter((i) => !ids.has(i.productId)).map((i) => `「${i.name}」（${reason(i)}）`))],
	}
}

export const reinstallRequest = (projectId: string, item: ProjectItem, guids?: string[]): InstallRequest => ({
	projectId,
	productIds: [item.productId],
	releaseId: item.releaseIds[0],
	entries: item.entries,
	...(guids ? { guids } : {}),
})

export const releaseInstallRequest = (productId: string, releaseId?: string): InstallRequest => ({
	productIds: [productId],
	releaseId,
})

export const updateRequest = (projectId: string, items: ProjectItem[]): InstallRequest => ({
	projectId,
	productIds: items.map((i) => i.productId),
})

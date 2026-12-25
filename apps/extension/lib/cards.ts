import type { BoothProduct, DownloadState } from "@avatance/shared"

export type FileStep = "downloading" | "sending" | "waiting" | "failed" | "stopped" | "ignored" | DownloadState

export interface CardFile {
	fileId: string
	name: string
	step: FileStep
	downloadId?: number
	hash?: string
	error?: string
}

export interface Card {
	key: string
	tabId: number
	product: BoothProduct | null
	image: string | null
	files: CardFile[]
	group: string[] | null
	at: number
}

export type CardTone = "busy" | "done" | "wait" | "error"
export type CardAction = "reveal" | "release" | "launch"

export interface CardView {
	key: string
	tone: CardTone
	title: string
	detail: string
	name: string
	shop: string
	image: string | null
	files: string[]
	action: CardAction | null
	life: number
}

const UNSORTED: FileStep[] = ["inbox", "update"]

export const unsortedHashes = (card: Card): string[] =>
	card.files.flatMap((f) => (UNSORTED.includes(f.step) && f.hash ? [f.hash] : []))

function settle(card: Card, name: string): Pick<CardView, "tone" | "title" | "detail" | "action" | "life"> {
	const steps = card.files.map((f) => f.step)
	const failed = card.files.find((f) => f.step === "failed")
	if (failed)
		return { tone: "error", title: "取り込みに失敗しました", detail: failed.error ?? "", action: null, life: 0 }
	if (steps.includes("waiting"))
		return {
			tone: "wait",
			title: "Avatance の起動後に取り込みます",
			detail: "ダウンロードは記録済みです。閉じても大丈夫です",
			action: "launch",
			life: 0,
		}
	const grouped = card.files.filter((f) => card.group?.includes(f.fileId))
	const stopped = steps.filter((s) => s === "stopped").length
	const expected = (card.group?.length ?? 0) - grouped.filter((f) => f.step === "stopped").length
	const arrived = grouped.filter((f) => f.step !== "downloading" && f.step !== "stopped").length
	if (steps.includes("downloading") || arrived < expected)
		return {
			tone: "busy",
			title: `${name}をダウンロードしています`,
			detail: expected ? `${arrived} / ${expected} 件を受け取りました` : "完了後に Avatance に取り込みます",
			action: null,
			life: 0,
		}
	if (steps.includes("sending"))
		return { tone: "busy", title: `${name}を取り込んでいます`, detail: "", action: null, life: 0 }
	if (stopped === steps.length && stopped)
		return {
			tone: "error",
			title: "ダウンロードが中断されました",
			detail: "必要な場合はもう一度ダウンロードしてください",
			action: null,
			life: 10000,
		}
	const rest = stopped ? `${stopped} 件のダウンロードが中断されました` : ""
	const unsorted = unsortedHashes(card)
	if (!unsorted.length)
		return {
			tone: "done",
			title: steps.every((s) => s === "ignored" || s === "stopped")
				? "除外している商品のため取り込みませんでした"
				: "Avatance に保存済みです",
			detail: rest,
			action: null,
			life: 6000,
		}
	const release = !!card.group && unsorted.length > 1
	return {
		tone: "done",
		title: steps.includes("update")
			? `${name}の新しいバージョンです`
			: `${unsorted.length} 件を未整理に追加しました`,
		detail:
			rest ||
			(release ? "1つのリリースとしてまとめて登録できます" : "Avatance で商品とバージョンを指定してください"),
		action: release ? "release" : "reveal",
		life: 10000,
	}
}

export function viewOf(card: Card): CardView {
	const name = card.product?.name ?? "ファイル"
	return {
		key: card.key,
		name,
		shop: card.product?.shop ?? "",
		image: card.image,
		files: card.files.map((f) => f.name).filter(Boolean),
		...settle(card, name),
	}
}

export function pickTab(
	tabs: { id?: number; url?: string }[],
	referrer: string,
	itemPage: (url: string) => boolean,
): number | null {
	const byReferrer = referrer && tabs.find((t) => t.url === referrer)
	const found = byReferrer || tabs.find((t) => t.url && itemPage(t.url))
	return found?.id ?? null
}

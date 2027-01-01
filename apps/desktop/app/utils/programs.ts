import type { AutoKind, PowerKind, ProgramPaths, ProgramReport } from "~~/shared/types"

const AUTO: Record<AutoKind, string> = {
	load: "Unity の起動時やプログラムの更新時に動く",
	import: "素材の読み込み時に動く",
	scene: "シーンの編集中に動く",
	build: "ビルドやアップロード時に動く",
}
const POWERS: Record<PowerKind, string> = {
	network: "外部との通信",
	process: "ほかのプログラムの起動",
	outside: "プロジェクト外の場所の参照",
	registry: "Windows の設定（レジストリ）の操作",
	load: "別のプログラムの読み込み",
	hidden: "内容を読み取れない長い文字列",
	unread: "大きさや形式により読み取れないプログラム",
}

export interface ProgramRow extends ProgramPaths {
	key: string
	label: string
}

export const programRows = ({ auto, powers, opaque }: ProgramReport): ProgramRow[] => [
	...auto.map((f) => ({ ...f, key: `auto:${f.kind}`, label: AUTO[f.kind] })),
	...powers.map((f) => ({ ...f, key: `power:${f.kind}`, label: POWERS[f.kind] })),
	...(opaque.count ? [{ ...opaque, key: "opaque", label: "中身を確認できないファイル（DLL など）" }] : []),
]

export function programAlert({ auto, powers, opaque }: ProgramReport): string {
	const labels = powers.map((f) => POWERS[f.kind])
	const fresh = [
		...powers.filter((f) => f.fresh).map((f) => POWERS[f.kind]),
		...(opaque.fresh && opaque.count ? ["DLL など"] : []),
	]
	if (fresh.length) return `導入済みのバージョンにはない記述が加わっています：${fresh.join("、")}`
	return auto.length && labels.length ? `自動で動くプログラムを含み、次の記述があります：${labels.join("、")}` : ""
}

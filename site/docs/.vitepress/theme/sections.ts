export const SECTION_IDS = [
	"top",
	"problems",
	"flow",
	"add",
	"search",
	"manage",
	"alcom",
	"unity",
	"sets",
	"projects",
	"plain",
	"index",
	"sequence",
	"others",
	"limits",
	"about",
] as const

export type SectionId = (typeof SECTION_IDS)[number]

export const SECTION_LABELS: Record<SectionId, string> = {
	top: "概要",
	problems: "課題",
	flow: "流れ",
	add: "追加",
	search: "管理",
	manage: "プロジェクト",
	alcom: "Packages",
	unity: "Assets",
	projects: "照合",
	sets: "セット",
	plain: "未対応",
	index: "自動更新",
	sequence: "順序",
	others: "その他",
	limits: "対象外",
	about: "About",
}

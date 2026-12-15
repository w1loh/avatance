export const SECTION_IDS = [
	"top",
	"problems",
	"flow",
	"search",
	"organize",
	"alcom",
	"unity",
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
	search: "検索",
	organize: "整理",
	alcom: "Packages",
	unity: "Assets",
	projects: "管理",
	plain: "通常の商品",
	index: "自動更新",
	sequence: "順序",
	others: "その他",
	limits: "対象外",
	about: "About",
}

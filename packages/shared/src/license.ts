import { z } from "zod"
import { plainText } from "./text"

export const VN3_GROUPS = [
	{
		label: "利用主体",
		items: [
			["A", "個人利用"],
			["B", "法人利用"],
		],
	},
	{
		label: "オンラインサービスへのアップロード",
		items: [
			["C", "ソーシャルコミュニケーションプラットフォーム"],
			["D", "オンラインゲームプラットフォーム"],
			["E", "オンラインサービス内での第三者への利用の許諾"],
		],
	},
	{
		label: "センシティブな表現",
		items: [
			["F", "性的表現"],
			["G", "暴力的表現"],
			["H", "政治活動・宗教活動"],
		],
	},
	{
		label: "加工",
		items: [
			["I", "調整"],
			["J", "改変"],
			["K", "他のデータを改変するための利用"],
			["L", "調整・改変の外部委託"],
		],
	},
	{
		label: "再配布・配布",
		items: [
			["M", "未改変状態での再配布"],
			["N", "改変したデータの配布"],
		],
	},
	{
		label: "メディア・プロダクトへの使用",
		items: [
			["O", "映像作品・配信・放送への利用"],
			["P", "出版物・電子出版物への利用"],
			["Q", "有体物（グッズ）への利用"],
			["R", "製品開発等のためのソフトウェアへの組み込み"],
		],
	},
	{
		label: "二次創作",
		items: [
			["S", "メッシュやウェイトを転用した衣装データの作成"],
			["T", "メッシュやウェイトを転用しない新たなデータの作成"],
			["U", "データをモチーフにした二次的著作物の作成"],
		],
	},
	{
		label: "その他",
		items: [
			["V", "クレジット表記"],
			["W", "権利義務の譲渡等"],
		],
	},
] as const satisfies readonly { label: string; items: readonly (readonly [string, string])[] }[]

export const VN3_LETTERS = VN3_GROUPS.flatMap((g) => g.items.map(([letter]) => letter))
export type Vn3Letter = (typeof VN3_LETTERS)[number]
const VN3_ITEMS = VN3_GROUPS.flatMap((g): readonly (readonly [string, string])[] => g.items) as readonly (readonly [
	Vn3Letter,
	string,
])[]
export const LICENSE_LEVELS = ["allow", "limited", "ask", "deny"] as const
export type LicenseLevel = (typeof LICENSE_LEVELS)[number]
export const LEVEL_LABELS: Record<LicenseLevel, string> = {
	allow: "許可",
	limited: "条件付き",
	ask: "要問い合わせ",
	deny: "禁止",
}

const text = (max: number) =>
	z
		.string()
		.max(max)
		.transform((value) => plainText(value).replace(/\s+/g, " ").trim())

export const LicenseTerm = z.object({ level: z.enum(LICENSE_LEVELS), text: text(200) })
export type LicenseTerm = z.infer<typeof LicenseTerm>

export const License = z.object({
	kind: z.literal("vn3"),
	base: z
		.string()
		.max(20)
		.regex(/^\d+(\.\d+)*$/),
	version: text(50).optional(),
	terms: z.partialRecord(z.enum(VN3_LETTERS as [Vn3Letter, ...Vn3Letter[]]), LicenseTerm),
	special: text(2000).optional(),
	document: z
		.object({
			sha256: z.string().regex(/^[0-9a-f]{64}$/),
			package: z
				.string()
				.max(1000)
				.regex(/^$|\.unitypackage$/i)
				.optional(),
			path: z
				.string()
				.max(1000)
				.regex(/\.pdf$/i)
				.optional(),
		})
		.optional(),
})
export type License = z.infer<typeof License>

const termLabel = (label: string, level: LicenseLevel) => `${label} ${LEVEL_LABELS[level]}`
export const LICENSE_TERM_OPTIONS = new Map(
	VN3_ITEMS.flatMap(([, item]) => LICENSE_LEVELS.map((level) => [item, level] as const)).map(
		([item, level], order) => [termLabel(item, level), { item, level: LEVEL_LABELS[level], order }],
	),
)
export const licenseTermLabels = (license: Pick<License, "terms">): string[] =>
	VN3_ITEMS.flatMap(([letter, label]) => {
		const term = license.terms[letter]
		return term ? [termLabel(label, term.level)] : []
	})

export function licenseLevel(letter: string, value: string): LicenseLevel {
	if (value.includes("許可しません")) return "deny"
	if (value.includes("問い合わせ")) return "ask"
	if (letter === "V") return value.startsWith("不要") ? "allow" : "limited"
	if (value === "許可します" || /^営利・非営利の目的問わず.*許可します$/.test(value)) return "allow"
	return "limited"
}

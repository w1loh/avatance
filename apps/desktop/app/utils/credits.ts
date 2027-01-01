import type { CreditExtra, CreditProduct, Credits } from "~~/shared/types"

export interface CreditRow {
	key: string
	kind: "asset" | "tool" | "extra"
	name: string
	by: string
	version: string
	url: string
	credit: CreditProduct["credit"] | null
	condition: string
}

const CREDIT_SECTIONS = [
	["asset", "使用アセット"],
	["tool", "使用ツール"],
	["extra", "その他"],
] as const

export const creditSections = (rows: CreditRow[]) =>
	CREDIT_SECTIONS.map(([kind, title]) => ({ kind, title, rows: rows.filter((r) => r.kind === kind) })).filter(
		(s) => s.rows.length,
	)

export const creditRows = (credits: Pick<Credits, "products" | "packages">): CreditRow[] => [
	...credits.products.map((p) => ({
		key: p.productId,
		kind: "asset" as const,
		name: p.name,
		by: p.shop,
		version: p.versions.join(" / "),
		url: p.url,
		credit: p.credit,
		condition: p.condition,
	})),
	...credits.packages.map((p) => ({
		key: `pkg:${p.name}`,
		kind: "tool" as const,
		name: p.displayName,
		by: p.author,
		version: p.version,
		url: p.url,
		credit: null,
		condition: "",
	})),
]

export const extraRows = (extras: CreditExtra[]): CreditRow[] =>
	extras.flatMap((extra, i) =>
		extra.name
			? [{ ...extra, key: `extra:${i}`, kind: "extra" as const, version: "", credit: null, condition: "" }]
			: [],
	)

export const isSdk = (row: CreditRow) => row.key.startsWith("pkg:com.vrchat.")

const escapeText = (text: string) => text.replace(/([\\[\]*_`<])/g, "\\$1")
const escapeUrl = (url: string) =>
	url.replace(/[()\s]/g, (c) => `%${c.charCodeAt(0).toString(16).toUpperCase().padStart(2, "0")}`)

export function creditMarkdown(rows: CreditRow[]): string {
	return creditSections(rows)
		.map(({ title, rows: list }) => {
			const lines = list.map((r) => {
				const linked = /^https?:\/\//i.test(r.url)
				const name = linked ? `[${escapeText(r.name)}](${escapeUrl(r.url)})` : escapeText(r.name)
				const by = r.by ? ` / ${escapeText(r.by)}` : ""
				const url = r.url && !linked ? ` ${escapeText(r.url)}` : ""
				return `- ${name}${by}${r.version ? `（${escapeText(r.version)}）` : ""}${url}`
			})
			return `## ${title}\n\n${lines.join("\n")}\n`
		})
		.join("\n")
}

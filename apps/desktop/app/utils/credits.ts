import type { CreditProduct, Credits } from "~~/shared/types"
import { type BoardColors, boardPalette } from "./boardColors"

export interface CreditRow {
	key: string
	kind: "asset" | "tool"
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
] as const

export const creditSections = (rows: CreditRow[]) =>
	CREDIT_SECTIONS.map(([kind, title]) => ({ kind, title, rows: rows.filter((r) => r.kind === kind) })).filter(
		(s) => s.rows.length,
	)

export const creditRows = (credits: Credits): CreditRow[] => [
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
		url: "",
		credit: null,
		condition: "",
	})),
]

export const isSdk = (row: CreditRow) => row.key.startsWith("pkg:com.vrchat.")

const escapeText = (text: string) => text.replace(/([\\[\]*_`])/g, "\\$1")
const escapeUrl = (url: string) =>
	url.replace(/[()\s]/g, (c) => `%${c.charCodeAt(0).toString(16).toUpperCase().padStart(2, "0")}`)

export function creditMarkdown(rows: CreditRow[]): string {
	return creditSections(rows)
		.map(({ title, rows: list }) => {
			const lines = list.map((r) => {
				const name = r.url ? `[${escapeText(r.name)}](${escapeUrl(r.url)})` : escapeText(r.name)
				const by = r.by ? ` / ${escapeText(r.by)}` : ""
				return `- ${name}${by}${r.version ? `（${escapeText(r.version)}）` : ""}`
			})
			return `## ${title}\n\n${lines.join("\n")}\n`
		})
		.join("\n")
}

const BOARD = { width: 1600, pad: 72, head: 110, subtitle: 40, section: 64, row: 76, foot: 56, max: 4096 }
const SIGNATURE = "Credit list created by Avatance"

type Line = { head: string } | { row: CreditRow }

function fit(context: CanvasRenderingContext2D, text: string, width: number): string {
	if (context.measureText(text).width <= width) return text
	let end = text.length
	while (end > 0 && context.measureText(`${text.slice(0, end)}…`).width > width) end--
	return `${text.slice(0, end)}…`
}

export function drawCredits(
	canvas: HTMLCanvasElement,
	title: string,
	rows: CreditRow[],
	font: string,
	colors: BoardColors,
): void {
	const palette = boardPalette(colors)
	const lines: Line[] = creditSections(rows).flatMap(({ title, rows: list }) => [
		{ head: title },
		...list.map((row) => ({ row })),
	])
	const { width, pad, section, row, foot, max } = BOARD
	const head = BOARD.head + (title ? BOARD.subtitle : 0)
	const fits = Math.floor((max - pad * 2 - head - foot) / row)
	const columns = Math.min(4, Math.max(lines.length > 16 ? 2 : 1, Math.ceil(lines.length / fits)))
	const perColumn = Math.ceil(lines.length / columns) || 1
	const height = Math.min(max, pad * 2 + head + perColumn * row + foot)
	canvas.width = width
	canvas.height = height
	const context = canvas.getContext("2d")!
	context.fillStyle = palette.back
	context.fillRect(0, 0, width, height)
	context.textBaseline = "alphabetic"
	context.fillStyle = palette.text
	context.font = `600 56px ${font}`
	context.fillText(fit(context, "Credits", width - pad * 2), pad, pad + 56)
	context.fillStyle = palette.sub
	context.font = `28px ${font}`
	if (title) context.fillText(fit(context, title, width - pad * 2), pad, pad + 104)
	context.font = `20px ${font}`
	context.textAlign = "right"
	context.fillText(SIGNATURE, width - pad, height - pad + 20)
	context.textAlign = "left"
	const columnWidth = (width - pad * 2 - (columns - 1) * pad) / columns
	lines.forEach((line, index) => {
		const x = pad + Math.floor(index / perColumn) * (columnWidth + pad)
		const y = pad + head + (index % perColumn) * row
		if ("head" in line) {
			context.fillStyle = palette.sub
			context.font = `600 26px ${font}`
			context.fillText(line.head, x, y + section - 16)
			context.fillStyle = palette.line
			context.fillRect(x, y + section - 6, columnWidth, 2)
			return
		}
		context.fillStyle = palette.text
		context.font = `500 30px ${font}`
		context.fillText(fit(context, line.row.name, columnWidth), x, y + 34)
		if (!line.row.by) return
		context.fillStyle = palette.sub
		context.font = `22px ${font}`
		context.fillText(fit(context, line.row.by, columnWidth), x, y + 64)
	})
}

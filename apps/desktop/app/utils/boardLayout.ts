import type { BoardFontName, BoardLayer, BoardLayout, BoardText } from "../../shared/types"
import { ASCENT, LINE } from "../../shared/types"
import { type BoardColors, boardPalette } from "./boardColors"
import { type CreditRow, creditSections } from "./credits"

export type Measure = (char: string, font: BoardFontName) => number

const SIZE = { width: 1600, height: 1000, radius: 20 }
const RAIL = { width: 460, pad: 56, mark: 52 }
const LIST = { x: 516, y: 40, width: 1000, row: 24 }
const BAR = { x: 1552, width: 8 }

export const cleanText = (text: string) =>
	text
		.normalize("NFC")
		.replace(/\s+/g, " ")
		.replace(/[\p{Cc}\p{Cf}\u{fe00}-\u{fe0f}]/gu, "")
		.trim()

export const boardText = (title: string, rows: CreditRow[]) =>
	["Credit list created by Avatance…", title, ...creditSections(rows).map((s) => s.title)]
		.concat(rows.flatMap((row) => [row.name, row.by, row.version, row.url]))
		.map(cleanText)
		.join("")

export function wrapText(text: string, limit: number, lines: number, width: (char: string) => number): string[] {
	const out: string[] = []
	let rest = Array.from(text)
	while (rest.length) {
		let used = 0
		let end = 0
		while (end < rest.length && used + width(rest[end]!) <= limit) used += width(rest[end++]!)
		if (end === rest.length) return [...out, rest.join("")]
		if (out.length === lines - 1) {
			while (end > 0 && used + width("…") > limit) used -= width(rest[--end]!)
			return [...out, `${rest.slice(0, end).join("").trimEnd()}…`]
		}
		const space = rest.lastIndexOf(" ", end)
		const cut = space > end / 2 ? space : Math.max(end, 1)
		out.push(rest.slice(0, cut).join("").trimEnd())
		rest = Array.from(rest.slice(cut).join("").trimStart())
	}
	return out
}

export function layoutBoard(title: string, rows: CreditRow[], colors: BoardColors, measure: Measure): BoardLayout {
	const { width, height, radius } = SIZE
	const palette = boardPalette(colors)
	const sections = creditSections(rows)
	const fixed: BoardLayer = { boxes: [], texts: [] }
	const list: BoardLayer = { boxes: [], texts: [] }

	function write(
		layer: BoardLayer,
		text: string,
		style: Pick<BoardText, "font" | "size" | "color" | "x" | "y" | "width"> & Partial<Pick<BoardText, "align">>,
		lines = 1,
	): number {
		const wrapped = wrapText(cleanText(text), style.width / style.size, lines, (char) => measure(char, style.font))
		if (!wrapped.length) return 0
		const tall = wrapped.length * style.size * LINE
		layer.texts.push({ align: "left", ...style, text: wrapped.join("\n"), height: tall })
		return tall
	}

	const { pad } = RAIL
	const rail = { x: pad, width: RAIL.width - pad * 2 }
	fixed.boxes.push(
		{ x: 0, y: 0, width: RAIL.width + radius, height, radius, color: palette.rail },
		{ x: RAIL.width, y: 0, width: radius, height, color: palette.back },
		{ x: RAIL.width - 2, y: 0, width: 2, height, color: palette.line },
	)
	let top = 56
	top += write(fixed, "Credits", { ...rail, font: "bold", size: 76, color: palette.text, y: top })
	top += write(fixed, title, { ...rail, font: "regular", size: 28, color: palette.sub, y: top }, 4) + 36
	for (const section of sections) {
		fixed.boxes.push({ ...rail, y: top, height: 2, color: palette.line })
		const row = { ...rail, font: "regular", size: 26, y: top + 14 } as const
		write(fixed, `${section.rows.length}`, { ...row, color: palette.sub, align: "right" })
		top += write(fixed, section.title, { ...row, color: palette.text }) + 28
	}
	const mark = { x: pad, y: height - pad - RAIL.mark, size: RAIL.mark, color: palette.text }
	const sign = { x: pad + RAIL.mark + 16, width: rail.width - RAIL.mark - 16 }
	write(fixed, "Credit list created by", { ...sign, font: "regular", size: 17, color: palette.sub, y: mark.y - 1 })
	write(fixed, "Avatance", { ...sign, font: "bold", size: 25, color: palette.text, y: mark.y + 20 })

	const view = { x: LIST.x, y: LIST.y, width: LIST.width, height: height - LIST.y * 2 }
	const side = 220
	let y = 16
	for (const section of sections) {
		y += write(list, section.title, { x: 0, y, width: view.width, font: "bold", size: 26, color: palette.sub }) + 14
		list.boxes.push({ x: 0, y, width: view.width, height: 2, color: palette.edge })
		for (const row of section.rows) {
			y += LIST.row
			const name = { x: 0, y, width: view.width - side, font: "bold", size: 34, color: palette.text } as const
			const small = { x: 0, width: view.width, font: "regular", size: 24, color: palette.sub } as const
			write(list, row.version, { ...small, x: name.width, y: y + 9, width: side, align: "right" })
			y += write(list, row.name, name, 2)
			y += write(list, row.by, { ...small, y })
			y += write(list, row.url, { ...small, y, color: palette.link })
			y += LIST.row - 4
			list.boxes.push({ x: 0, y, width: view.width, height: 2, color: palette.line })
		}
		y += 52
	}
	return {
		width,
		height,
		radius,
		back: palette.back,
		body: palette.body,
		mark,
		fixed,
		list,
		view,
		length: Math.max(y - 36, view.height),
		bar: {
			...BAR,
			y: view.y,
			height: view.height,
			radius: BAR.width / 2,
			color: palette.line,
			handle: palette.sub,
		},
	}
}

export const baselines = ({ y, size, text }: BoardText) =>
	text.split("\n").map((line, i) => ({ line, y: y + (ASCENT + i * LINE) * size }))

import { ASCENT, type BoardFontName, type BoardLayer, type BoardLayout, type BoardText, LINE } from "../../shared/board"
import { type BoardColors, boardPalette } from "./boardColors"
import { type CreditRow, creditSections } from "./credits"

export type Measure = (char: string, font: BoardFontName) => number

const SIZE = { width: 1600, height: 1000, radius: 20 }
const RAIL = { width: 460, pad: 56, mark: 52 }
const LIST = { x: 516, y: 40, width: 1000, row: 24, version: 220 }
const BAR = { x: 1552, width: 8 }
const SIGN = ["Credit list created by", "Avatance"] as const

export const cleanText = (text: string) =>
	text
		.normalize("NFC")
		.replace(/\s+/g, " ")
		.replace(/[\p{Cc}\p{Cf}\u{fe00}-\u{fe0f}]/gu, "")
		.trim()

export const boardText = (title: string, rows: CreditRow[]) =>
	[...SIGN, "…", title, ...creditSections(rows).map((s) => s.title)]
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

type Palette = ReturnType<typeof boardPalette>
type Sections = ReturnType<typeof creditSections>
type Style = Pick<BoardText, "font" | "size" | "color" | "x" | "y" | "width"> & Partial<Pick<BoardText, "align">>

function newLayer(measure: Measure) {
	const layer: BoardLayer = { boxes: [], texts: [] }
	const write = (text: string, style: Style, lines = 1): number => {
		const wrapped = wrapText(cleanText(text), style.width / style.size, lines, (char) => measure(char, style.font))
		if (!wrapped.length) return 0
		const height = wrapped.length * style.size * LINE
		layer.texts.push({ align: "left", ...style, text: wrapped.join("\n"), height })
		return height
	}
	return { layer, write }
}

function layoutRail(title: string, sections: Sections, palette: Palette, measure: Measure) {
	const { layer, write } = newLayer(measure)
	const { height, radius } = SIZE
	const { pad } = RAIL
	const rail = { x: pad, width: RAIL.width - pad * 2 }
	layer.boxes.push(
		{ x: 0, y: 0, width: RAIL.width + radius, height, radius, color: palette.rail },
		{ x: RAIL.width, y: 0, width: radius, height, color: palette.back },
		{ x: RAIL.width - 2, y: 0, width: 2, height, color: palette.line },
	)
	let y = 56
	y += write("Credits", { ...rail, font: "bold", size: 76, color: palette.text, y })
	y += write(title, { ...rail, font: "regular", size: 28, color: palette.sub, y }, 4) + 36
	for (const section of sections) {
		layer.boxes.push({ ...rail, y, height: 2, color: palette.line })
		const row = { ...rail, font: "regular", size: 26, y: y + 14 } as const
		write(`${section.rows.length}`, { ...row, color: palette.sub, align: "right" })
		y += write(section.title, { ...row, color: palette.text }) + 28
	}
	const mark = { x: pad, y: height - pad - RAIL.mark, size: RAIL.mark, color: palette.text }
	const sign = { x: pad + RAIL.mark + 16, width: rail.width - RAIL.mark - 16 }
	write(SIGN[0], { ...sign, font: "regular", size: 17, color: palette.sub, y: mark.y - 1 })
	write(SIGN[1], { ...sign, font: "bold", size: 25, color: palette.text, y: mark.y + 20 })
	return { fixed: layer, mark }
}

function layoutList(sections: Sections, palette: Palette, measure: Measure) {
	const { layer, write } = newLayer(measure)
	const { width } = LIST
	const small = { x: 0, width, font: "regular", size: 24, color: palette.sub } as const
	const name = { x: 0, width: width - LIST.version, font: "bold", size: 34, color: palette.text } as const
	let y = 16
	for (const section of sections) {
		y += write(section.title, { x: 0, y, width, font: "bold", size: 26, color: palette.sub }) + 14
		layer.boxes.push({ x: 0, y, width, height: 2, color: palette.edge })
		for (const row of section.rows) {
			y += LIST.row
			write(row.version, { ...small, x: name.width, y: y + 9, width: LIST.version, align: "right" })
			y += write(row.name, { ...name, y }, 2)
			y += write(row.by, { ...small, y })
			y += write(row.url, { ...small, y, color: palette.link })
			y += LIST.row - 4
			layer.boxes.push({ x: 0, y, width, height: 2, color: palette.line })
		}
		y += 52
	}
	return { list: layer, length: y - 36 }
}

export function layoutBoard(title: string, rows: CreditRow[], colors: BoardColors, measure: Measure): BoardLayout {
	const palette = boardPalette(colors)
	const sections = creditSections(rows)
	const { list, length } = layoutList(sections, palette, measure)
	const view = { x: LIST.x, y: LIST.y, width: LIST.width, height: SIZE.height - LIST.y * 2 }
	return {
		...SIZE,
		...layoutRail(title, sections, palette, measure),
		back: palette.back,
		body: palette.body,
		list,
		view,
		length: Math.max(length, view.height),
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

import type { BoardFontName } from "../../shared/types"

const FAMILIES = ["Poppins", "M PLUS 2 Variable"]
const FAMILY = FAMILIES.map((name) => `"${name}"`).join(", ")
const WEIGHTS: Record<BoardFontName, number> = { regular: 500, bold: 600 }
const EM = 100

export const fontOf = (font: BoardFontName, size: number, fallback = "sans-serif") =>
	`${WEIGHTS[font]} ${size}px ${FAMILY}, ${fallback}`

export const boardContext = (width: number, height: number, readable = false) =>
	new OffscreenCanvas(width, height).getContext("2d", { willReadFrequently: readable })!

export const loadGlyphs = (text: string) =>
	Promise.all((["regular", "bold"] as const).map((font) => document.fonts.load(fontOf(font, EM), text)))

export const parseRanges = (text: string): [number, number][] =>
	text.split(",").map((part) => {
		const [from, to] = part.trim().replace(/^U\+/i, "").split("-") as [string, string?]
		const edge = (fill: string) => Number.parseInt(from.replaceAll("?", fill), 16)
		return [edge("0"), to ? Number.parseInt(to, 16) : edge("F")]
	})

export function newCoverage(): (char: string) => boolean {
	const ranges = [...document.fonts]
		.filter(({ family }) => FAMILIES.includes(family.replaceAll('"', "")))
		.flatMap(({ unicodeRange }) => parseRanges(unicodeRange))
	return (char) => {
		const code = char.codePointAt(0)!
		return ranges.some(([from, to]) => code >= from && code <= to)
	}
}

export function newMeasure() {
	const context = boardContext(1, 1)
	const known = new Map<string, number>()
	return (char: string, font: BoardFontName) => {
		const key = `${font}${char}`
		let width = known.get(key)
		if (width === undefined) {
			context.font = fontOf(font, EM)
			known.set(key, (width = context.measureText(char).width / EM))
		}
		return width
	}
}

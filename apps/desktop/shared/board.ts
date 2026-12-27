import { roundedSlab, type Slab } from "./slab"

export const ASCENT = 0.88
export const LINE = 1.4
export const BOARD_WIDTH = 2
const BODY = { bezel: 0.012, depth: 0.03, gap: 0.004 }
export const ROUND = { side: 128, radius: 62 }
export type BoardFontName = "regular" | "bold"
export interface BoardBox {
	x: number
	y: number
	width: number
	height: number
	color: string
	radius?: number
}
export interface BoardText {
	text: string
	font: BoardFontName
	size: number
	color: string
	x: number
	y: number
	width: number
	height: number
	align: "left" | "right"
}
export interface BoardLayer {
	boxes: BoardBox[]
	texts: BoardText[]
}
export interface BoardLayout {
	width: number
	height: number
	radius: number
	back: string
	body: string
	mark: { x: number; y: number; size: number; color: string }
	fixed: BoardLayer
	list: BoardLayer
	view: { x: number; y: number; width: number; height: number }
	length: number
	bar: BoardBox & { handle: string }
}
export type BoardGlyph = [
	unicode: number,
	x: number,
	y: number,
	width: number,
	height: number,
	bearingX: number,
	bearingY: number,
	advance: number,
]
export interface BoardFont {
	png: string
	size: number
	padding: number
	glyphs: BoardGlyph[]
}
export interface Board {
	mark: string
	round: string
	layout: BoardLayout
	fonts: Record<BoardFontName, BoardFont>
}

export const channels = (hex: string) =>
	[1, 3, 5].map((i) => Number.parseInt(hex.slice(i, i + 2), 16)) as [number, number, number]

export type BoardSize = Pick<BoardLayout, "width" | "height" | "radius">

export function bodySlab({ width, height, radius }: BoardSize, away: 1 | -1): Slab {
	const { bezel, depth, gap } = BODY
	const unit = BOARD_WIDTH / width
	return roundedSlab(
		BOARD_WIDTH + bezel * 2,
		height * unit + bezel * 2,
		radius * unit + bezel,
		away * gap,
		away * (gap + depth),
	)
}

export function boundsOf(positions: number[]): { min: number[]; max: number[] } {
	const axes = [0, 1, 2].map((axis) => positions.filter((_, i) => i % 3 === axis))
	return { min: axes.map((values) => Math.min(...values)), max: axes.map((values) => Math.max(...values)) }
}

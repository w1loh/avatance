import {
	type Board,
	type BoardFont,
	type BoardFontName,
	type BoardGlyph,
	type BoardLayout,
	ROUND,
} from "../../shared/board"
import { boardContext, fontOf, newCoverage } from "./boardGlyphs"
import { tintMark } from "./boardMark"
import { signedDistance } from "./sdf"

const PLANS = [
	[1024, 64],
	[2048, 64],
	[2048, 52],
	[2048, 40],
	[2048, 32],
] as const
const SCALE = 2
const SLICE = 12
const MARK = 256
const ASCII = Array.from({ length: 95 }, (_, i) => String.fromCharCode(32 + i))

interface Drawn {
	char: string
	left: number
	top: number
	width: number
	height: number
	advance: number
}

function charsOf(layout: BoardLayout, font: BoardFontName): string[] {
	const texts = [...layout.fixed.texts, ...layout.list.texts].filter((text) => text.font === font)
	return [...new Set([...ASCII, "…", ...texts.flatMap(({ text }) => Array.from(text))])]
		.filter((char) => char !== "\n")
		.sort()
}

function newChecker(font: BoardFontName) {
	const side = 64
	const context = boardContext(side, side, true)
	const raster = (char: string, fallback: string) => {
		context.clearRect(0, 0, side, side)
		context.font = fontOf(font, 36, fallback)
		context.fillText(char, 12, 44)
		return new Uint32Array(context.getImageData(0, 0, side, side).data.buffer)
	}
	const covers = newCoverage()
	return (char: string) => {
		if (!covers(char) || /\p{Emoji_Presentation}/u.test(char)) return false
		const other = raster(char, "monospace")
		return raster(char, "serif").every((pixel, i) => pixel === other[i])
	}
}

function measureGlyphs(chars: string[], font: BoardFontName, size: number): Drawn[] {
	const context = boardContext(1, 1)
	context.font = fontOf(font, size)
	return chars.map((char) => {
		const box = context.measureText(char)
		const [left, right] = [Math.ceil(box.actualBoundingBoxLeft), Math.ceil(box.actualBoundingBoxRight)]
		const [top, bottom] = [Math.ceil(box.actualBoundingBoxAscent), Math.ceil(box.actualBoundingBoxDescent)]
		const blank = !char.trim()
		return {
			char,
			left,
			top,
			width: blank ? 0 : Math.max(0, left + right),
			height: blank ? 0 : Math.max(0, top + bottom),
			advance: box.width,
		}
	})
}

export function packShelves(sizes: { width: number; height: number }[], side: number): [number, number][] | null {
	const spots: [number, number][] = []
	let [x, y, shelf] = [0, 0, 0]
	const order = sizes.map((_, i) => i).sort((a, b) => sizes[b]!.height - sizes[a]!.height || a - b)
	for (const i of order) {
		const { width, height } = sizes[i]!
		if (x + width > side) [x, y, shelf] = [0, y + shelf, 0]
		if (width > side || y + height > side) return null
		spots[i] = [x, y]
		x += width
		shelf = Math.max(shelf, height)
	}
	return spots
}

function plan(chars: string[], font: BoardFontName) {
	for (const [side, size] of PLANS) {
		const padding = size / 8
		const glyphs = measureGlyphs(chars, font, size)
		const cells = glyphs.map(({ width, height }) =>
			width && height ? { width: width + padding * 2, height: height + padding * 2 } : { width: 0, height: 0 },
		)
		const spots = packShelves(cells, side)
		if (spots) return { side, size, padding, glyphs, cells, spots }
	}
	throw new Error("文字の種類が多すぎるため、フォントを作成できません。商品を減らしてください。")
}

function drawField(
	cell: { width: number; height: number },
	glyph: Drawn,
	font: BoardFontName,
	size: number,
	padding: number,
) {
	const [width, height] = [cell.width * SCALE, cell.height * SCALE]
	const context = boardContext(width, height, true)
	context.font = fontOf(font, size * SCALE)
	context.fillText(glyph.char, (padding + glyph.left) * SCALE, (padding + glyph.top) * SCALE)
	const pixels = context.getImageData(0, 0, width, height).data
	const far = signedDistance(
		Uint8Array.from({ length: width * height }, (_, i) => pixels[i * 4 + 3]!),
		width,
		height,
	)
	const image = new ImageData(cell.width, cell.height)
	for (let y = 0; y < cell.height; y++)
		for (let x = 0; x < cell.width; x++) {
			let sum = 0
			for (let k = 0; k < SCALE * SCALE; k++)
				sum += far[(y * SCALE + Math.floor(k / SCALE)) * width + x * SCALE + (k % SCALE)]!
			const distance = sum / SCALE ** 3
			const at = (y * cell.width + x) * 4
			image.data.fill(255, at, at + 3)
			image.data[at + 3] = Math.round(255 * Math.min(1, Math.max(0, 0.5 - distance / (2 * (padding + 1)))))
		}
	return image
}

async function eachPaced<T>(items: Iterable<T>, run: (item: T) => void) {
	let last = performance.now()
	for (const item of items) {
		run(item)
		if (performance.now() - last < SLICE) continue
		await new Promise((resolve) => setTimeout(resolve))
		last = performance.now()
	}
}

const pngOf = async (canvas: OffscreenCanvas) =>
	new Uint8Array(await (await canvas.convertToBlob({ type: "image/png" })).arrayBuffer()).toBase64()

async function buildFont(layout: BoardLayout, font: BoardFontName): Promise<BoardFont> {
	const known = newChecker(font)
	const chars: string[] = []
	await eachPaced(charsOf(layout, font), (char) => known(char) && chars.push(char))
	const { side, size, padding, glyphs, cells, spots } = plan(chars, font)
	const context = boardContext(side, side)
	await eachPaced(glyphs.entries(), ([i, glyph]) => {
		if (!glyph.width || !glyph.height) return
		context.putImageData(drawField(cells[i]!, glyph, font, size, padding), ...spots[i]!)
	})
	return {
		png: await pngOf(context.canvas),
		size,
		padding,
		glyphs: glyphs.map(({ char, left, top, width, height, advance }, i): BoardGlyph => {
			const [x, y] = spots[i]!
			const spot = width && height ? [x + padding, side - y - padding - height, width, height] : [0, 0, 0, 0]
			return [char.codePointAt(0)!, ...(spot as [number, number, number, number]), -left, top, advance]
		}),
	}
}

function drawRound() {
	const context = boardContext(ROUND.side, ROUND.side)
	context.fillStyle = "#ffffff"
	context.roundRect(0, 0, ROUND.side, ROUND.side, ROUND.radius)
	context.fill()
	return context.canvas
}

export const buildBoard = async (layout: BoardLayout, logo: HTMLImageElement): Promise<Board> => ({
	layout,
	round: await pngOf(drawRound()),
	mark: await pngOf(tintMark(logo, MARK, "#ffffff")),
	fonts: { regular: await buildFont(layout, "regular"), bold: await buildFont(layout, "bold") },
})

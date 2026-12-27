import type { BoardBox, BoardLayer, BoardLayout, BoardSize } from "../../shared/board"
import { boardContext, fontOf } from "./boardGlyphs"
import { baselines, type Measure } from "./boardLayout"
import { tintMark } from "./boardMark"

const DETAIL = 2

export const handleOf = ({ bar, view, length }: BoardLayout, scroll: number) => {
	const height = (bar.height * view.height) / length
	return { ...bar, y: bar.y + (bar.height - height) * scroll, height, color: bar.handle }
}

export const scrollable = ({ view, length }: BoardLayout) => length > view.height

export function newPainter({ width, height, radius }: BoardSize, measure: Measure, logo: HTMLImageElement) {
	const context = boardContext(width * DETAIL, height * DETAIL)
	let mark: { color: string; image: OffscreenCanvas } | undefined

	function fill({ x, y, width, height, color, radius = 0 }: BoardBox) {
		context.fillStyle = color
		context.beginPath()
		context.roundRect(x, y, width, height, radius)
		context.fill()
	}
	function draw({ boxes, texts }: BoardLayer, from = -Infinity, to = Infinity) {
		const seen = (one: { y: number; height: number }) => one.y < to && one.y + one.height > from
		for (const box of boxes) if (seen(box)) fill(box)
		for (const text of texts) {
			if (!seen(text)) continue
			context.fillStyle = text.color
			context.font = fontOf(text.font, text.size)
			for (const { line, y } of baselines(text)) {
				const chars = Array.from(line, (char) => ({ char, width: measure(char, text.font) * text.size }))
				let x = text.x
				if (text.align === "right") x += text.width - chars.reduce((sum, char) => sum + char.width, 0)
				for (const { char, width } of chars) {
					context.fillText(char, x, y)
					x += width
				}
			}
		}
	}
	return (layout: BoardLayout, scroll: number): ImageBitmap => {
		const { view, length } = layout
		const offset = (length - view.height) * scroll
		context.setTransform(DETAIL, 0, 0, DETAIL, 0, 0)
		context.clearRect(0, 0, width, height)
		fill({ x: 0, y: 0, width, height, radius, color: layout.back })
		draw(layout.fixed)
		const { x, y, size, color } = layout.mark
		if (mark?.color !== color) mark = { color, image: tintMark(logo, size * DETAIL, color) }
		context.drawImage(mark.image, x, y, size, size)
		context.save()
		context.beginPath()
		context.rect(view.x, view.y, view.width, view.height)
		context.clip()
		context.translate(view.x, view.y - offset)
		draw(layout.list, offset, offset + view.height)
		context.restore()
		if (scrollable(layout)) {
			fill(layout.bar)
			fill(handleOf(layout, scroll))
		}
		return context.canvas.transferToImageBitmap()
	}
}

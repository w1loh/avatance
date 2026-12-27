import { roundedSlab } from "../../shared/slab"
import { BOARD_BODY, BOARD_WIDTH, type BoardBox, type BoardLayer, type BoardLayout } from "../../shared/types"
import { boardContext, fontOf } from "./boardGlyphs"
import { baselines, type Measure } from "./boardLayout"
import type { Look } from "./looks"
import type { Vec } from "./matrix"
import type { Model } from "./mesh"

const DETAIL = 2
export const FACE = { name: "face", texture: 0 }
const BODY = "body"

type Frame = Pick<BoardLayout, "width" | "height" | "radius">

export function boardModel({ width, height, radius }: Frame): Model {
	const { bezel, depth, gap } = BOARD_BODY
	const unit = BOARD_WIDTH / width
	const [x, y] = [BOARD_WIDTH / 2, (height * unit) / 2]
	const slab = roundedSlab((x + bezel) * 2, (y + bezel) * 2, radius * unit + bezel, -gap, -gap - depth)
	const first = slab.positions.length / 3
	const face = [-1, 1].flatMap((v) => [-1, 1].flatMap((h) => [h * x, v * y, 0]))
	const positions = Float32Array.from([...slab.positions, ...face])
	const count = positions.length / 3
	const quad = [0, 1, 3, 0, 3, 2]
	const front = quad.map((i) => first + i)
	const lines = [...slab.edges, ...[0, 1, 1, 3, 3, 2, 2, 0].map((i) => first + i)]
	const triangles = [...slab.triangles, ...front]
	return {
		positions,
		joints: new Uint16Array(count * 4),
		weights: Uint8Array.from({ length: count * 4 }, (_, i) => (i % 4 ? 0 : 255)),
		lines: Uint32Array.from(lines),
		triangles: Uint32Array.from(triangles),
		meshes: [{ points: [0, count], lines: [0, lines.length], triangles: [0, triangles.length], shapes: [] }],
		parts: [
			{
				name: BODY,
				mesh: 0,
				points: Uint32Array.from(slab.triangles),
				uvs: new Float32Array(slab.triangles.length * 2),
			},
			{
				name: FACE.name,
				mesh: 0,
				points: Uint32Array.from(front),
				uvs: Float32Array.from(quad.flatMap((i) => [i & 1, 1 - (i >> 1)])),
			},
		],
		bones: [{ name: "", parent: -1, position: [0, 0, 0] }],
		min: [-x - bezel, -y - bezel, -gap - depth],
		max: [x + bezel, y + bezel, 0],
	}
}

const rgb = (hex: string) => [1, 3, 5].map((i) => Number.parseInt(hex.slice(i, i + 2), 16) / 255) as Vec

export function boardLooks({ body }: BoardLayout): Map<string, Look> {
	const look = (color: Vec, texture: number | null): Look => ({
		color: [...color, 1],
		alpha: texture !== null,
		cutoff: 0,
		texture,
	})
	return new Map([
		[BODY, look(rgb(body), null)],
		[FACE.name, look([1, 1, 1], FACE.texture)],
	])
}

export const handleOf = ({ bar, view, length }: BoardLayout, scroll: number) => {
	const height = (bar.height * view.height) / length
	return { ...bar, y: bar.y + (bar.height - height) * scroll, height, color: bar.handle }
}

export const scrollable = ({ view, length }: BoardLayout) => length > view.height

export function tintMark(logo: HTMLImageElement, size: number, color: string): OffscreenCanvas {
	const context = boardContext(size, size)
	context.drawImage(logo, 0, 0, size, size)
	context.globalCompositeOperation = "source-in"
	context.fillStyle = color
	context.fillRect(0, 0, size, size)
	return context.canvas
}

export async function loadMark(): Promise<HTMLImageElement> {
	const logo = new Image(500, 500)
	logo.src = "/logo.svg"
	await logo.decode()
	return logo
}

export function newPainter({ width, height, radius }: Frame, measure: Measure, logo: HTMLImageElement) {
	const context = boardContext(width * DETAIL, height * DETAIL)
	context.scale(DETAIL, DETAIL)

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
		context.clearRect(0, 0, width, height)
		fill({ x: 0, y: 0, width, height, radius, color: layout.back })
		draw(layout.fixed)
		const { x, y, size, color } = layout.mark
		context.drawImage(tintMark(logo, size * DETAIL, color), x, y, size, size)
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
		const copy = boardContext(context.canvas.width, context.canvas.height)
		copy.drawImage(context.canvas, 0, 0)
		return copy.canvas.transferToImageBitmap()
	}
}

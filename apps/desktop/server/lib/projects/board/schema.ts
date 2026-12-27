import { z } from "zod"
import type { Board } from "../../../../shared/board"
import { MAX_BOARD_IMAGE } from "./texture"

export const MAX_BOARD_BODY = 32 * 1024 * 1024
const MAX_ITEMS = 20_000

const Size = z.number().min(-1e6).max(1e6)
const Color = z.string().regex(/^#[0-9a-f]{6}$/i)
const Png = z.base64().max(Math.ceil(MAX_BOARD_IMAGE / 3) * 4)
const Area = z.object({ x: Size, y: Size, width: Size, height: Size })
const Box = Area.extend({ color: Color, radius: z.number().min(0).max(1000).optional() })
const Text = Box.extend({
	text: z.string().max(2000),
	font: z.enum(["regular", "bold"]),
	size: z.number().positive().max(1000),
	align: z.enum(["left", "right"]),
})
const Layer = z.object({ boxes: z.array(Box).max(MAX_ITEMS), texts: z.array(Text).max(MAX_ITEMS) })
const Font = z.object({
	png: Png,
	size: z.number().positive().max(1000),
	padding: z.number().positive().max(100),
	glyphs: z.array(z.tuple([z.int().min(1).max(0x10ffff), Size, Size, Size, Size, Size, Size, Size])).max(MAX_ITEMS),
})

export const BoardSchema: z.ZodType<Board> = z.object({
	mark: Png,
	round: Png,
	layout: z.object({
		width: z.number().positive().max(10_000),
		height: z.number().positive().max(10_000),
		radius: z.number().min(0).max(1000),
		back: Color,
		body: Color,
		mark: z.object({ x: Size, y: Size, size: Size, color: Color }),
		fixed: Layer,
		list: Layer,
		view: Area,
		length: z.number().positive().max(1e6),
		bar: Box.extend({ handle: Color }),
	}),
	fonts: z.object({ regular: Font, bold: Font }),
})

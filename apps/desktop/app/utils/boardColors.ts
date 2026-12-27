import { channels } from "../../shared/board"

export interface BoardColors {
	back: string
	text: string
}

export const BOARD_PRESETS: { name: string; colors: BoardColors }[] = [
	{ name: "ダーク", colors: { back: "#212121", text: "#e4e4e2" } },
	{ name: "ライト", colors: { back: "#fcfcfb", text: "#1d1d1b" } },
	{ name: "ネイビー", colors: { back: "#14213d", text: "#eef2fa" } },
	{ name: "ワイン", colors: { back: "#3a1420", text: "#f8edf0" } },
	{ name: "フォレスト", colors: { back: "#16301f", text: "#edf5ef" } },
	{ name: "サクラ", colors: { back: "#fbe8ee", text: "#4a2431" } },
]

const HEX = /^#[0-9a-f]{6}$/i

export const isBoardColors = (value: unknown): value is BoardColors =>
	!!value &&
	typeof value === "object" &&
	HEX.test((value as BoardColors).back) &&
	HEX.test((value as BoardColors).text)

export function mixColor(from: string, to: string, amount: number): string {
	const end = channels(to)
	return `#${channels(from)
		.map((v, i) =>
			Math.round(v + (end[i]! - v) * amount)
				.toString(16)
				.padStart(2, "0"),
		)
		.join("")}`
}

const LUMA = [0.299, 0.587, 0.114]
const isDark = (hex: string) => channels(hex).reduce((sum, v, i) => sum + v * LUMA[i]!, 0) < 128

export function boardPalette({ back, text }: BoardColors) {
	const shade = isDark(back) ? 0.24 : 0.05
	return {
		back,
		text,
		sub: mixColor(back, text, 0.65),
		link: mixColor(back, text, 0.85),
		line: mixColor(back, text, 0.12),
		edge: mixColor(back, text, 0.3),
		rail: mixColor(back, "#000000", shade),
		body: mixColor(back, "#000000", shade * 2),
	}
}

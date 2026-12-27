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
	const channel = (hex: string, index: number) => Number.parseInt(hex.slice(1 + index * 2, 3 + index * 2), 16)
	return `#${[0, 1, 2]
		.map((i) =>
			Math.round(channel(from, i) + (channel(to, i) - channel(from, i)) * amount)
				.toString(16)
				.padStart(2, "0"),
		)
		.join("")}`
}

const isDark = (hex: string) =>
	[0.299, 0.587, 0.114].reduce(
		(sum, rate, i) => sum + rate * Number.parseInt(hex.slice(1 + i * 2, 3 + i * 2), 16),
		0,
	) < 128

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

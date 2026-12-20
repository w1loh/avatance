export interface BoardColors {
	back: string
	text: string
}

export const BOARD_PRESETS: { name: string; colors: BoardColors }[] = [
	{ name: "ダーク", colors: { back: "#15171c", text: "#f2f3f5" } },
	{ name: "ライト", colors: { back: "#f6f5f2", text: "#1d1f24" } },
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

export const boardPalette = ({ back, text }: BoardColors) => ({
	back,
	text,
	sub: mixColor(back, text, 0.62),
	line: mixColor(back, text, 0.18),
})

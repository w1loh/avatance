export type Tone = "info" | "ok" | "warn" | "error"

interface Swatch {
	background: string
	color: string
	text: string
	night: string
}

export const TONES: Record<Tone, Swatch> = {
	info: { background: "#f2f2f2", color: "#5c5c5c", text: "#5c5c5c", night: "#a6a6a6" },
	ok: { background: "#e3e3e3", color: "#1f1f1f", text: "#1f1f1f", night: "#e6e6e6" },
	warn: { background: "#3d3d3d", color: "#ffffff", text: "#3d3d3d", night: "#d4d4d4" },
	error: { background: "#fbe9e7", color: "#a8322d", text: "#a8322d", night: "#f09a94" },
}

const ACCENT = { background: "#2e2e2e", color: "#ffffff", night: "#e6e6e6", nightText: "#1a1a1a" }
const BORDER = { light: "#d4d4d4", night: "#4a4a4a" }

export const paletteVariables = (): Record<string, string> => ({
	...Object.fromEntries(
		Object.entries(TONES).map(([tone, { text, night }]) => [`--${tone}`, `light-dark(${text}, ${night})`]),
	),
	"--accent": `light-dark(${ACCENT.background}, ${ACCENT.night})`,
	"--accent-text": `light-dark(${ACCENT.color}, ${ACCENT.nightText})`,
	"--border": `light-dark(${BORDER.light}, ${BORDER.night})`,
})

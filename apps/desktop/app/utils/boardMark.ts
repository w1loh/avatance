import { boardContext } from "./boardGlyphs"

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
	await logo.decode().catch(() => {
		throw new Error("ロゴを読み込めませんでした。")
	})
	return logo
}

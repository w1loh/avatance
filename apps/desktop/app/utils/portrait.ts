const SIZE = 1024
const SAVED = 512
const MARGIN = 1.06

export function findBox({ data, width, height }: Pick<ImageData, "data" | "width" | "height">) {
	let [left, top, right, bottom] = [width, height, -1, -1]
	for (let y = 0; y < height; y++)
		for (let x = 0; x < width; x++) {
			if (!data[(y * width + x) * 4 + 3]) continue
			left = Math.min(left, x)
			right = Math.max(right, x)
			top = Math.min(top, y)
			bottom = y
		}
	if (right < 0) return null
	const side = Math.max(right - left + 1, bottom - top + 1) * MARGIN
	return { x: (left + right + 1 - side) / 2, y: (top + bottom + 1 - side) / 2, side }
}

export function drawPortrait(source: HTMLCanvasElement, draw: () => void): string | null {
	const { width, height } = source
	Object.assign(source, { width: SIZE, height: SIZE })
	draw()
	const whole = new OffscreenCanvas(SIZE, SIZE).getContext("2d", { willReadFrequently: true })!
	whole.drawImage(source, 0, 0)
	Object.assign(source, { width, height })
	draw()
	const box = findBox(whole.getImageData(0, 0, SIZE, SIZE))
	if (!box) return null
	const saved = document.createElement("canvas")
	Object.assign(saved, { width: SAVED, height: SAVED })
	const pen = saved.getContext("2d")!
	pen.imageSmoothingQuality = "high"
	pen.drawImage(whole.canvas, box.x, box.y, box.side, box.side, 0, 0, SAVED, SAVED)
	return saved.toDataURL("image/webp", 0.85)
}

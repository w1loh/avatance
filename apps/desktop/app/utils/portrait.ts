import type { Rig } from "./humanoid"
import type { Model } from "./mesh"
import type { Closeup } from "./viewer"

const SIZE = 1024
const SAVED = 512
const MARGIN = 1.06
const HALF = 128
const CROWN = 0.9
const FACE = { yaw: -0.35, pitch: 0.05, room: 0.72, lift: 0.5 }

export function closeupOfFace(
	{ positions, joints, weights }: Pick<Model, "positions" | "joints" | "weights">,
	{ joints: places, roles }: Pick<Rig, "joints" | "roles">,
): Closeup | null {
	const neck = places.get("head")
	if (!neck) return null
	const heights: number[] = []
	for (let i = 0; i * 3 < positions.length; i++) {
		const height = positions[i * 3 + 1]! - neck[1]
		if (height > 0 && weights[i * 4]! >= HALF && roles[joints[i * 4]!] === "head") heights.push(height)
	}
	if (!heights.length) return null
	const size = heights.sort((a, b) => a - b)[Math.floor((heights.length - 1) * CROWN)]!
	return {
		center: [neck[0], neck[1] + size * FACE.lift, neck[2]],
		half: size * FACE.room,
		yaw: FACE.yaw,
		pitch: FACE.pitch,
	}
}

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

function capture(source: HTMLCanvasElement, draw: () => void, restore: () => void) {
	const { width, height } = source
	Object.assign(source, { width: SIZE, height: SIZE })
	draw()
	const whole = new OffscreenCanvas(SIZE, SIZE).getContext("2d", { willReadFrequently: true })!
	whole.drawImage(source, 0, 0)
	Object.assign(source, { width, height })
	restore()
	return whole
}

function shrink({ canvas }: OffscreenCanvasRenderingContext2D, { x, y, side } = { x: 0, y: 0, side: SIZE }): string {
	const saved = document.createElement("canvas")
	Object.assign(saved, { width: SAVED, height: SAVED })
	const pen = saved.getContext("2d")!
	pen.imageSmoothingQuality = "high"
	pen.drawImage(canvas, x, y, side, side, 0, 0, SAVED, SAVED)
	return saved.toDataURL("image/webp", 0.85)
}

export function drawPortrait(source: HTMLCanvasElement, draw: () => void): string | null {
	const whole = capture(source, draw, draw)
	const box = findBox(whole.getImageData(0, 0, SIZE, SIZE))
	return box && shrink(whole, box)
}

const SEEN = 0.08

export function coverage(data: Uint8ClampedArray): number {
	let seen = 0
	for (let i = 3; i < data.length; i += 4) if (data[i]) seen++
	return (seen * 4) / data.length
}

export function drawScenery(source: HTMLCanvasElement, drawBare: () => void, draw: () => void): string | null {
	const bare = capture(source, drawBare, draw)
	if (coverage(bare.getImageData(0, 0, SIZE, SIZE).data) < SEEN) return null
	return shrink(capture(source, draw, draw))
}

export function drawSquare(source: HTMLCanvasElement, draw: () => void, restore = draw): string | null {
	const whole = capture(source, draw, restore)
	return findBox(whole.getImageData(0, 0, SIZE, SIZE)) && shrink(whole)
}

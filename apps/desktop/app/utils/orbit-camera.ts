import { chain, depthOf, orthographic, perspective, translation, turn, type Vec } from "./matrix"

export type Projection = "iso" | "persp"

export const FOV = 0.7
const REACH = 1.6
export const RIGHT_ANGLE = Math.PI / 2

export interface Camera {
	yaw: number
	pitch: number
	distance: number
	target: Vec
}

export interface Extent {
	center: Vec
	radius: number
	corners: Vec[]
}

export const reachOf = (models: { min: Vec; max: Vec }[]): Extent => {
	const min = [0, 1, 2].map((axis) => Math.min(...models.map((m) => m.min[axis]!)))
	const max = [0, 1, 2].map((axis) => Math.max(...models.map((m) => m.max[axis]!)))
	return {
		center: min.map((v, i) => (v + max[i]!) / 2) as Vec,
		radius: Math.max(Math.hypot(...max.map((v, i) => v - min[i]!)) / 2, 1e-6),
		corners: [0, 1, 2, 3, 4, 5, 6, 7].map((i) => [0, 1, 2].map((a) => ((i >> a) & 1 ? max : min)[a]!) as Vec),
	}
}

export const viewOf = ({ yaw, pitch, distance }: Camera, center: Vec) =>
	new Float32Array(chain(translation([0, 0, -distance]), turn(pitch, 1, 2), turn(yaw, 2, 0), translation(center, -1)))

export const centerOf = ({ target }: Camera, pivot: Vec) => pivot.map((v, i) => v + target[i]!) as Vec

export const withLens = (camera: Camera, projection: Projection, lens: number): Camera =>
	projection === "iso" ? camera : { ...camera, distance: (camera.distance * Math.tan(FOV / 2)) / Math.tan(lens / 2) }

export function pan(camera: Camera, canvas: HTMLCanvasElement, dx: number, dy: number) {
	const scale = (2 * camera.distance * Math.tan(FOV / 2)) / Math.max(canvas.clientHeight, 1)
	const r = chain(turn(camera.pitch, 1, 2), turn(camera.yaw, 2, 0))
	for (let i = 0; i < 3; i++) camera.target[i]! += (-r[i * 4]! * dx + r[i * 4 + 1]! * dy) * scale
}

export function framing(
	camera: Camera,
	pivot: Vec,
	extent: Extent,
	projection: Projection,
	aspect: number,
	lens = FOV,
) {
	const view = viewOf(withLens(camera, projection, lens), centerOf(camera, pivot))
	const depth = depthOf(view, extent.center)
	const depths = extent.corners.map((corner) => depthOf(view, corner))
	const [near, far] = [depth - extent.radius * REACH, depth + extent.radius * REACH]
	return {
		view,
		depths: [Math.min(...depths), Math.max(...depths)] as [number, number],
		projection:
			projection === "iso"
				? orthographic(camera.distance * Math.tan(FOV / 2), aspect, near, far)
				: perspective(lens, aspect, Math.max(near, extent.radius * 0.01), far),
	}
}

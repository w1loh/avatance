import { RIGHT_ANGLE, type Camera } from "~/utils/orbit-camera"
import type { StageView } from "./useStage"

const ARROWS: Record<string, [number, number]> = {
	ArrowLeft: [-1, 0],
	ArrowRight: [1, 0],
	ArrowUp: [0, -1],
	ArrowDown: [0, 1],
}
const TURN = 0.01
const TURN_KEY = 0.15
const PAN_KEY = 20
const LEFT = 0

export function useOrbit(viewer: () => StageView | undefined, paint: () => void, nearest = 0.1) {
	let start: Camera | undefined
	let drag: { x: number; y: number; pans: boolean } | null = null
	const pointed = ref(false)

	const copy = (camera: Camera) => ({ ...camera, target: [...camera.target] as typeof camera.target })
	function remember() {
		const view = viewer()
		if (view) start = copy(view.camera)
	}
	function look(yaw: number, pitch: number) {
		const view = viewer()
		if (!view) return
		view.camera.yaw = yaw
		view.camera.pitch = Math.min(RIGHT_ANGLE, Math.max(-RIGHT_ANGLE, pitch))
		paint()
	}
	function turn(yaw: number, pitch: number) {
		const view = viewer()
		if (view) look(view.camera.yaw + yaw, view.camera.pitch + pitch)
	}
	function pan(dx: number, dy: number) {
		viewer()?.pan(dx, dy)
		paint()
	}
	function reset() {
		const view = viewer()
		if (!view || !start) return
		Object.assign(view.camera, copy(start))
		paint()
	}

	function down(event: PointerEvent) {
		pointed.value = true
		if (!viewer()) return
		drag = { x: event.clientX, y: event.clientY, pans: event.button !== LEFT }
		;(event.currentTarget as HTMLElement).setPointerCapture(event.pointerId)
	}
	function move(event: PointerEvent) {
		if (!drag) return
		const [dx, dy] = [event.clientX - drag.x, event.clientY - drag.y]
		drag = { ...drag, x: event.clientX, y: event.clientY }
		if (drag.pans || event.shiftKey) pan(dx, dy)
		else turn(dx * TURN, dy * TURN)
	}
	function up() {
		drag = null
	}
	function zoom(event: WheelEvent) {
		const view = viewer()
		if (!view || !start) return
		const next = view.camera.distance * Math.exp(event.deltaY * 0.001)
		view.camera.distance = Math.min(start.distance * 4, Math.max(start.distance * nearest, next))
		paint()
	}
	function key(event: KeyboardEvent) {
		const arrow = ARROWS[event.key]
		if (event.key === "Home") reset()
		else if (arrow && event.shiftKey) pan(arrow[0] * PAN_KEY, arrow[1] * PAN_KEY)
		else if (arrow) turn(arrow[0] * TURN_KEY, arrow[1] * TURN_KEY)
		else return
		pointed.value = false
		event.preventDefault()
	}
	function blur() {
		pointed.value = false
	}

	return { pointed, remember, look, reset, down, move, up, zoom, key, blur }
}

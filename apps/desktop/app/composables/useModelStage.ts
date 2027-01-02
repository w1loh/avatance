import { drawPortrait, drawSquare } from "~/utils/portrait"
import { viewer, type Projection, type View, type Viewer, type ViewMode } from "~/utils/viewer"
import type { Figure } from "./useModelMotion"
import type { MotionSource } from "./useMotions"

export function useModelStage(source?: MotionSource) {
	const mode = ref<ViewMode>("color")
	const projection = ref<Projection>("iso")
	const camera = shallowRef({ yaw: 0, pitch: 0 })
	const count = ref(0)
	let canvas: HTMLCanvasElement | undefined
	let view: Viewer | undefined
	let frame = 0
	const orbit = useOrbit(() => (count.value ? view : undefined), paint)
	const motion = useModelMotion(paint, source)

	function paint() {
		frame ||= requestAnimationFrame(() => {
			frame = 0
			if (!view) return
			view.setMode(mode.value)
			view.setProjection(projection.value)
			view.draw()
			const { yaw, pitch } = view.camera
			if (camera.value.yaw !== yaw || camera.value.pitch !== pitch) camera.value = { yaw, pitch }
		})
	}
	function picture(): string | null {
		const shown = view
		return shown && canvas ? drawPortrait(canvas, shown.draw) : null
	}
	function snapshot(): string | null {
		const shown = view
		return shown && canvas ? drawSquare(canvas, shown.draw) : null
	}
	function face(): string | null {
		const shown = view
		const closeup = motion.face()
		return shown && canvas && closeup ? drawSquare(canvas, () => shown.drawCloseup(closeup), shown.draw) : null
	}
	function ink() {
		if (!view || !canvas) return
		const [r, g, b] = getComputedStyle(canvas)
			.color.match(/[\d.]+/g)!
			.map(Number)
		view.setInk([r! / 255, g! / 255, b! / 255])
		paint()
	}
	function add(figure: Omit<Figure, "layer">, leads: boolean, from?: View): Figure {
		view ??= viewer(canvas!)
		const added: Figure = { ...figure, layer: view.add(figure.model) }
		motion.add(added, leads)
		if (!count.value++) {
			view.focus(added.layer, from)
			orbit.remember()
		}
		ink()
		return added
	}
	function remove(figure: Figure) {
		motion.remove(figure)
		view?.remove(figure.layer)
		count.value--
		paint()
	}
	function dress() {
		motion.dress()
		paint()
	}

	const resize = new ResizeObserver(([entry]) => {
		if (!canvas || !entry) return
		const box = entry.devicePixelContentBoxSize?.[0]
		canvas.width = Math.max(1, box ? box.inlineSize : Math.round(entry.contentRect.width * devicePixelRatio))
		canvas.height = Math.max(1, box ? box.blockSize : Math.round(entry.contentRect.height * devicePixelRatio))
		paint()
	})
	const themes = new MutationObserver(ink)
	function mount(element: HTMLCanvasElement) {
		canvas = element
		resize.observe(element)
		themes.observe(document.documentElement, { attributeFilter: ["class"] })
	}
	watch([mode, projection], paint)
	onBeforeUnmount(() => {
		resize.disconnect()
		themes.disconnect()
		cancelAnimationFrame(frame)
		view?.dispose()
		view = undefined
	})

	const ready = computed(() => count.value > 0)
	return { mount, add, remove, dress, paint, picture, snapshot, face, ready, camera, mode, projection, orbit, motion }
}

export type ModelStage = ReturnType<typeof useModelStage>

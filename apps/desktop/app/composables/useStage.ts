import type { Camera, Projection } from "~/utils/orbit-camera"
import { drawSquare } from "~/utils/portrait"

export interface StageView {
	camera: Camera
	pan: (dx: number, dy: number) => void
	draw: () => void
	setProjection: (projection: Projection) => void
	setLens: (lens: number) => void
	dispose: () => void
}

interface Options<V> {
	projection: Projection
	nearest?: number
	prepare?: (view: V) => void
	themed?: (view: V, canvas: HTMLCanvasElement) => void
}

export function useStage<V extends StageView>(
	create: (canvas: HTMLCanvasElement) => V,
	ready: Ref<boolean>,
	{ projection: first, nearest, prepare, themed }: Options<V>,
) {
	const projection = ref<Projection>(first)
	const { radians: lens } = useLens()
	const camera = shallowRef({ yaw: 0, pitch: 0 })
	let canvas: HTMLCanvasElement | undefined
	let view: V | undefined
	let frame = 0
	const orbit = useOrbit(() => (ready.value ? view : undefined), paint, nearest)

	function paint() {
		frame ||= requestAnimationFrame(() => {
			frame = 0
			if (!view) return
			prepare?.(view)
			view.setProjection(projection.value)
			view.setLens(lens.value)
			view.draw()
			const { yaw, pitch } = view.camera
			if (camera.value.yaw !== yaw || camera.value.pitch !== pitch) camera.value = { yaw, pitch }
		})
	}
	const shoot = (draw: (canvas: HTMLCanvasElement, view: V) => string | null) =>
		view && canvas ? draw(canvas, view) : null
	const snapshot = () => shoot((source, shown) => drawSquare(source, shown.draw))
	const open = () => (view ??= create(canvas!))
	function theme() {
		if (!view || !canvas) return
		themed?.(view, canvas)
		paint()
	}
	const resize = new ResizeObserver(([entry]) => {
		if (!canvas || !entry) return
		const box = entry.devicePixelContentBoxSize?.[0]
		canvas.width = Math.max(1, box ? box.inlineSize : Math.round(entry.contentRect.width * devicePixelRatio))
		canvas.height = Math.max(1, box ? box.blockSize : Math.round(entry.contentRect.height * devicePixelRatio))
		paint()
	})
	const themes = new MutationObserver(theme)
	function mount(element: HTMLCanvasElement) {
		canvas = element
		resize.observe(element)
		themes.observe(document.documentElement, { attributeFilter: ["class"] })
	}
	watch([projection, lens], paint)
	onBeforeUnmount(() => {
		resize.disconnect()
		themes.disconnect()
		cancelAnimationFrame(frame)
		view?.dispose()
		view = undefined
	})
	return { mount, open, theme, paint, shoot, snapshot, ready, camera, projection, orbit }
}

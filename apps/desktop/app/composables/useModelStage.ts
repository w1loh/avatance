import { drawPortrait, drawSquare } from "~/utils/portrait"
import { viewer, type View, type Viewer, type ViewMode } from "~/utils/viewer"
import type { Figure } from "./useModelMotion"
import type { MotionSource } from "./useMotions"

function ink(view: Viewer, canvas: HTMLCanvasElement) {
	const [r, g, b] = getComputedStyle(canvas)
		.color.match(/[\d.]+/g)!
		.map(Number)
	view.setInk([r! / 255, g! / 255, b! / 255])
}

export function useModelStage(source?: MotionSource) {
	const mode = ref<ViewMode>("color")
	const count = ref(0)
	const ready = computed(() => count.value > 0)
	const stage = useStage(viewer, ready, {
		projection: "iso",
		prepare: (view) => view.setMode(mode.value),
		themed: ink,
	})
	const { open, paint, shoot, theme, orbit } = stage
	const motion = useModelMotion(paint, source)

	const picture = () => shoot((canvas, view) => drawPortrait(canvas, view.draw))
	function face(): string | null {
		const closeup = motion.face()
		return closeup && shoot((canvas, view) => drawSquare(canvas, () => view.drawCloseup(closeup), view.draw))
	}
	function add(figure: Omit<Figure, "layer">, leads: boolean, from?: View): Figure {
		const view = open()
		const added: Figure = { ...figure, layer: view.add(figure.model) }
		motion.add(added, leads)
		if (!count.value++) {
			view.focus(added.layer, from)
			orbit.remember()
		}
		theme()
		return added
	}
	function remove(figure: Figure) {
		motion.remove(figure)
		open().remove(figure.layer)
		count.value--
		paint()
	}
	function dress() {
		motion.dress()
		paint()
	}
	watch(mode, paint)
	return { ...stage, add, remove, dress, picture, face, mode, motion }
}

export type ModelStage = ReturnType<typeof useModelStage>

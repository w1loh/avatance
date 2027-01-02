import { drawScenery } from "~/utils/portrait"
import type { World } from "~/utils/world"
import type { Outlook } from "~/utils/world-outlook"
import { worldViewer, type WorldViewer } from "~/utils/world-viewer"
import type { WorldMessage, WorldRequest } from "~/workers/world"

const NEAREST = 0.01

export const worldRequest = (projectId: string, scene: string): WorldRequest => ({
	base: `/api/projects/${projectId}/worlds`,
	scene,
})

export function useWorldStage(request: WorldRequest) {
	const outlook = shallowRef<Outlook | null>(null)
	const roofless = ref(false)
	const missing = ref(0)
	const aim = (view: WorldViewer) => view.setCut(roofless.value ? outlook.value!.cut : null)
	const ready = computed(() => !!outlook.value)
	const stage = useStage(worldViewer, ready, {
		projection: "persp",
		nearest: NEAREST,
		prepare: aim,
	})
	const { open, orbit, paint, shoot } = stage

	function show(world: World) {
		open().show(world)
		roofless.value = world.outlook.roofed
		outlook.value = world.outlook
		missing.value = world.missing
		orbit.remember()
		paint()
	}
	const picture = () =>
		shoot((canvas, view) => {
			aim(view)
			view.setProjection("iso")
			return drawScenery(canvas, view.drawBare, view.draw)
		})
	const load = useWorkerLoading()
	function start() {
		const worker = new Worker(new URL("../workers/world.ts", import.meta.url), { type: "module" })
		return load<Extract<WorldMessage, { type: "world" }>>(worker, request, {
			place: ({ world }) => show(world),
			texture(index, image) {
				open().setTexture(index, image)
				paint()
			},
		})
	}
	watch(roofless, paint)
	return { ...stage, picture, roofless, missing, loading: start() }
}

export type WorldStage = ReturnType<typeof useWorldStage>

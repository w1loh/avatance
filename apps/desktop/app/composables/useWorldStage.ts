import { drawScenery } from "~/utils/portrait"
import type { Outlook, World } from "~/utils/world"
import { worldViewer } from "~/utils/world-viewer"
import type { WorldMessage, WorldRequest } from "~/workers/world"

const NEAREST = 0.01

export const worldRequest = (projectId: string, scene: string): WorldRequest => ({
	base: `/api/projects/${projectId}/worlds`,
	scene,
})

export function useWorldStage(request: WorldRequest) {
	const outlook = shallowRef<Outlook | null>(null)
	const roofless = ref(false)
	const ready = computed(() => !!outlook.value)
	const stage = useStage(worldViewer, ready, {
		projection: "persp",
		nearest: NEAREST,
		prepare: (view) => view.setCut(roofless.value ? outlook.value!.cut : null),
	})
	const { open, orbit, paint, shoot } = stage

	function show(world: World) {
		open().show(world)
		roofless.value = world.outlook.roofed
		outlook.value = world.outlook
		orbit.remember()
		paint()
	}
	const picture = () =>
		shoot((canvas, view) => {
			view.setCut(roofless.value ? outlook.value!.cut : null)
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
	return { ...stage, picture, roofless, loading: start() }
}

export type WorldStage = ReturnType<typeof useWorldStage>

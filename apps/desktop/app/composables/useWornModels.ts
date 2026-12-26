import type { Edits } from "~/utils/clip"
import type { ModelRequest } from "~/workers/model"
import type { ModelLoading } from "./useModelLoader"
import type { Figure } from "./useModelMotion"
import type { ModelStage } from "./useModelStage"

interface Wearing {
	request: ModelRequest
	leads: boolean
	edits: Edits
}

export function useWornModels(stage: ModelStage) {
	const open = useModelLoader(stage)
	const loadings = shallowReactive(new Map<string, ModelLoading>())
	const figures = shallowReactive(new Map<string, Figure>())
	const tickets = new Map<string, symbol>()
	let queue: Promise<void> = Promise.resolve()

	function detach(id: string) {
		const figure = figures.get(id)
		if (figure) stage.remove(figure)
		figures.delete(id)
	}
	function cancel(id: string) {
		tickets.delete(id)
		loadings.get(id)?.stop()
		loadings.delete(id)
	}
	async function load(id: string, ticket: symbol, { request, leads, edits }: Wearing) {
		if (tickets.get(id) !== ticket) return
		const placed = (figure: Figure) => {
			detach(id)
			figures.set(id, figure)
		}
		const loading = open(request, { leads, edits, placed })
		loadings.set(id, loading)
		await loading.done
		if (loading.problem.value && tickets.get(id) === ticket) detach(id)
	}
	function put(id: string, wearing: Wearing) {
		cancel(id)
		const ticket = Symbol()
		tickets.set(id, ticket)
		queue = queue.then(() => load(id, ticket, wearing))
	}
	function remove(id: string) {
		cancel(id)
		detach(id)
	}
	function dress(id: string) {
		const figure = figures.get(id)
		if (figure) stage.dress(figure)
	}
	onBeforeUnmount(() => tickets.clear())

	return { loadings, figures, has: (id: string) => tickets.has(id), put, remove, dress }
}

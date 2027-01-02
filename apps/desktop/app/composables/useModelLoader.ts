import type { Edits } from "~/utils/clip"
import type { ModelMessage, ModelRequest } from "~/workers/model"
import type { Figure } from "./useModelMotion"
import type { ModelStage } from "./useModelStage"

interface Options {
	leads: boolean
	edits?: Edits
	placed?: (figure: Figure) => void
}

export function useModelLoader(stage: ModelStage) {
	const load = useWorkerLoading()

	return function open(request: ModelRequest, { leads, edits, placed }: Options) {
		const figure = shallowRef<Figure | null>(null)
		const worker = new Worker(new URL("../workers/model.ts", import.meta.url), { type: "module" })
		const loading = load<Extract<ModelMessage, { type: "model" | "looks" }>>(worker, request, {
			place(shape) {
				if (shape.type === "looks") {
					figure.value?.layer.setLooks(new Map(shape.looks))
					return stage.paint()
				}
				const { model, stats, actors, clips, rules } = shape
				if (!model.lines.length) throw new Error("表示できる形状がありません")
				figure.value = stage.add({ model, stats, actors, clips, rules, edits }, leads)
				placed?.(figure.value)
			},
			texture(index, image) {
				figure.value?.layer.setTexture(index, image)
				stage.paint()
			},
		})
		return { ...loading, figure }
	}
}

export type ModelLoading = ReturnType<ReturnType<typeof useModelLoader>>

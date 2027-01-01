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
	const running = new Set<() => void>()
	onBeforeUnmount(() => running.forEach((stop) => stop()))

	return function open(request: ModelRequest, { leads, edits, placed }: Options) {
		const progress = ref<number | null>(0)
		const problem = ref("")
		const coloring = ref<string | null>(null)
		const figure = shallowRef<Figure | null>(null)
		const { promise: done, resolve } = Promise.withResolvers<void>()
		const worker = new Worker(new URL("../workers/model.ts", import.meta.url), { type: "module" })

		function stop() {
			coloring.value = null
			worker.terminate()
			running.delete(stop)
			resolve()
		}
		function fail(message: string) {
			problem.value = message
			stop()
		}
		function place({ model, stats, actors, clips, rules }: Extract<ModelMessage, { type: "model" }>) {
			if (!model.lines.length) return fail("表示できる形状がありません")
			try {
				figure.value = stage.add({ model, stats, actors, clips, rules, edits }, leads)
				coloring.value = "色を読み込んでいます"
				placed?.(figure.value)
			} catch (error) {
				fail((error as Error).message)
			}
		}
		worker.onerror = () => fail("モデルを読み込めませんでした。")
		worker.onmessage = ({ data }: MessageEvent<ModelMessage>) => {
			switch (data.type) {
				case "progress":
					progress.value = data.total ? Math.floor((data.loaded / data.total) * 100) : 0
					break
				case "parsing":
					progress.value = null
					break
				case "model":
					place(data)
					break
				case "looks":
					figure.value?.layer.setLooks(new Map(data.looks))
					stage.paint()
					break
				case "textures":
					coloring.value = `テクスチャを読み込んでいます ${data.done}/${data.total}`
					break
				case "texture":
					figure.value?.layer.setTexture(data.index, data.image)
					stage.paint()
					break
				case "error":
					fail(data.message)
					break
				case "end":
					stop()
			}
		}
		running.add(stop)
		worker.postMessage(request)

		const label = computed(() =>
			progress.value === null ? "形状を解析しています" : `読み込み中 ${progress.value}%`,
		)
		return { progress, problem, coloring, figure, label, done, stop }
	}
}

export type ModelLoading = ReturnType<ReturnType<typeof useModelLoader>>

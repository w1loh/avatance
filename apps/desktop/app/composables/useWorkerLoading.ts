import type { TextureMessage } from "~/workers/transfer"

export type LoadingMessage =
	| { type: "progress"; loaded: number; total: number }
	| { type: "parsing" }
	| TextureMessage
	| { type: "end" }
	| { type: "error"; message: string }

interface Handlers<Shape> {
	place: (shape: Shape) => void
	texture: (index: number, image: ImageBitmap) => void
}

export function useWorkerLoading() {
	const running = new Set<() => void>()
	onBeforeUnmount(() => running.forEach((stop) => stop()))

	return function load<Shape extends { type: string }>(
		worker: Worker,
		request: object,
		{ place, texture }: Handlers<Shape>,
	) {
		const progress = ref<number | null>(0)
		const problem = ref("")
		const coloring = ref<string | null>(null)
		const { promise: done, resolve } = Promise.withResolvers<void>()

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
		function show(shape: Shape) {
			try {
				coloring.value = "色を読み込んでいます"
				place(shape)
			} catch (error) {
				fail((error as Error).message)
			}
		}
		worker.onerror = () => fail("モデルを読み込めませんでした。")
		worker.onmessage = ({ data }: MessageEvent<LoadingMessage | Shape>) => {
			const message = data as LoadingMessage
			switch (message.type) {
				case "progress":
					progress.value = message.total ? Math.floor((message.loaded / message.total) * 100) : 0
					break
				case "parsing":
					progress.value = null
					break
				case "textures":
					coloring.value = `テクスチャを読み込んでいます ${message.done}/${message.total}`
					break
				case "texture":
					texture(message.index, message.image)
					break
				case "error":
					fail(message.message)
					break
				case "end":
					stop()
					break
				default:
					show(data as Shape)
			}
		}
		running.add(stop)
		worker.postMessage(request)

		const label = computed(() =>
			progress.value === null ? "形状を解析しています" : `読み込み中 ${progress.value}%`,
		)
		return { progress, problem, coloring, label, done, stop }
	}
}

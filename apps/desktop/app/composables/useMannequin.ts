import { FOLDER, LOOKS, openMannequin, TEXTURES } from "~/utils/mannequin"
import type { Figure } from "./useModelMotion"
import type { ModelStage } from "./useModelStage"

async function open(name: string): Promise<Response> {
	const response = await fetch(`${FOLDER}/${name}`)
	if (!response.ok) throw new ApiError("見本のモデルを読み込めませんでした。")
	return response
}

export function useMannequin(stage: ModelStage) {
	const problem = ref("")
	let turn = 0
	let figure: Figure | null = null
	onBeforeUnmount(() => turn++)

	async function paint(layer: Figure["layer"], name: string, index: number, mine: number) {
		const image = await createImageBitmap(await (await open(`${name}.webp`)).blob(), {
			imageOrientation: "flipY",
			premultiplyAlpha: "premultiply",
		})
		if (mine !== turn) return image.close()
		layer.setTexture(index, image)
		stage.paint()
	}
	async function load() {
		const mine = ++turn
		problem.value = ""
		try {
			const packed = (await open("model.bin")).body!.pipeThrough(new DecompressionStream("gzip"))
			const model = openMannequin(await new Response(packed).arrayBuffer())
			if (mine !== turn) return
			figure = stage.add({ model, actors: [], clips: [] }, true)
			const { layer } = figure
			layer.setLooks(new Map(Object.entries(LOOKS)))
			await Promise.all(TEXTURES.map((name, index) => paint(layer, name, index, mine)))
		} catch (error) {
			if (mine === turn)
				problem.value = error instanceof ApiError ? error.message : "見本のモデルを表示できませんでした。"
		}
	}
	function remove() {
		turn++
		if (figure) stage.remove(figure)
		figure = null
	}
	return { problem, load, remove }
}

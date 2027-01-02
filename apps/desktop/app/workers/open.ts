import { buffersOfModel, packModel, type PackedModel } from "../utils/packed-model"
import { tryOpen } from "../utils/prefab"
import { download } from "./transfer"

export interface OpenRequest {
	index: number
	url: string
}
export interface OpenAnswer {
	index: number
	model: PackedModel | null
}

async function open(url: string): Promise<PackedModel | null> {
	const file = await download(url).then(tryOpen, () => null)
	return file && !(file instanceof Error) ? packModel(file) : null
}

self.onmessage = async ({ data: { index, url } }: MessageEvent<OpenRequest>) => {
	const model = await open(url).catch(() => null)
	const answer: OpenAnswer = { index, model }
	postMessage(answer, model ? buffersOfModel(model) : [])
}

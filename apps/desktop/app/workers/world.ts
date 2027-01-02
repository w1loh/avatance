import type { WorldLook } from "../../shared/types"
import type { ModelFile } from "../utils/model-file"
import { openUrl } from "../utils/open-url"
import { unpackModel } from "../utils/packed-model"
import { isBuiltin, openBuiltin } from "../utils/primitives"
import { buffersOfWorld, readWorld, type World } from "../utils/world"
import type { OpenAnswer, OpenRequest } from "./open"
import { sendTextures, type TextureMessage } from "./transfer"

const READERS = 3
const AHEAD = 2
const TEXTURE = 512

export interface WorldRequest {
	base: string
	scene: string
}
export type WorldMessage =
	| { type: "progress"; loaded: number; total: number }
	| { type: "parsing" }
	| { type: "world"; world: World }
	| TextureMessage
	| { type: "end" }
	| { type: "error"; message: string }

const send = (message: WorldMessage, transfer: Transferable[] = []) => postMessage(message, transfer)

function openAll(base: string, paths: string[]): Promise<(ModelFile | null)[]> {
	const files = paths.map((path) => (isBuiltin(path) ? openBuiltin() : null))
	const waiting = [...paths.keys()].filter((index) => !files[index])
	const total = waiting.length
	const { promise, resolve, reject } = Promise.withResolvers<(ModelFile | null)[]>()
	let loaded = 0
	const readers = Array.from({ length: Math.min(READERS, total) }, () => {
		const reader = new Worker(new URL("./open.ts", import.meta.url), { type: "module" })
		const ask = () => {
			const index = waiting.shift()
			if (index === undefined) return
			const url = `${base}/model?${new URLSearchParams({ path: paths[index]! })}`
			reader.postMessage({ index, url } satisfies OpenRequest)
		}
		reader.onmessage = ({ data: { index, model } }: MessageEvent<OpenAnswer>) => {
			if (model) files[index] = unpackModel(model)
			send({ type: "progress", loaded: ++loaded, total })
			if (loaded === total) resolve(files)
			else ask()
		}
		reader.onerror = () => reject(new Error("モデルを読み込めませんでした。"))
		for (let i = 0; i < AHEAD; i++) ask()
		return reader
	})
	if (!total) resolve(files)
	return promise.finally(() => readers.forEach((reader) => reader.terminate()))
}

async function showWorld({ base, scene }: WorldRequest) {
	const look: WorldLook = await (await openUrl(`${base}/look?${new URLSearchParams({ path: scene })}`)).json()
	const files = await openAll(
		base,
		look.models.map(({ path }) => path),
	)
	send({ type: "parsing" })
	const world = readWorld(look, files)
	const looks = world.draws.map((draw) => draw.look)
	send({ type: "world", world }, buffersOfWorld(world))
	await sendTextures(look.id, looks, TEXTURE, send)
}

self.onmessage = async ({ data }: MessageEvent<WorldRequest>) => {
	try {
		await showWorld(data)
		send({ type: "end" })
	} catch (error) {
		send({ type: "error", message: error instanceof Error ? error.message : "ワールドを読み込めませんでした。" })
	}
}

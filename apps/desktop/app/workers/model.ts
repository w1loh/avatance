import type { ModelLook } from "../../shared/types"
import { readModel, type Model } from "../utils/fbx"
import { matchLooks } from "../utils/looks"
import type { Look } from "../utils/viewer"

export interface ModelRequest {
	model: string
	look: string
}

export type ModelMessage =
	| { type: "progress"; loaded: number; total: number }
	| { type: "parsing" }
	| { type: "model"; model: Model }
	| { type: "looks"; looks: [string, Look][] }
	| { type: "textures"; done: number; total: number }
	| { type: "texture"; index: number; image: ImageBitmap }
	| { type: "end" }
	| { type: "error"; message: string }

const send = (message: ModelMessage, transfer: Transferable[] = []) => postMessage(message, transfer)

async function download(url: string, progress?: (loaded: number, total: number) => void) {
	const response = await fetch(url)
	if (!response.ok) {
		const body = await response.json().catch(() => null)
		throw new Error(body?.error?.message ?? "読み込みに失敗しました。")
	}
	const total = Number(response.headers.get("content-length")) || 0
	const chunks: Uint8Array[] = []
	let loaded = 0
	const reader = response.body!.getReader()
	for (;;) {
		const { done, value } = await reader.read()
		if (done) break
		chunks.push(value)
		loaded += value.length
		progress?.(loaded, total)
	}
	const data = new Uint8Array(loaded)
	let at = 0
	for (const chunk of chunks) {
		data.set(chunk, at)
		at += chunk.length
	}
	return data
}

self.onmessage = async ({ data: base }: MessageEvent<ModelRequest>) => {
	const pending: Promise<ModelLook | null> = fetch(base.look)
		.then((r) => (r.ok ? r.json() : null))
		.catch(() => null)
	try {
		const data = await download(base.model, (loaded, total) => send({ type: "progress", loaded, total }))
		send({ type: "parsing" })
		const model = readModel(data)
		const names = model.parts.map((p) => p.name)
		send({ type: "model", model }, [
			model.positions.buffer,
			model.lines.buffer,
			model.triangles.buffer,
			...model.parts.flatMap((p) => [p.positions.buffer, p.uvs.buffer]),
		])
		const look = await pending
		if (!model.parts.length || !look?.id) return send({ type: "end" })
		const looks = [...matchLooks(names, look.materials)]
		send({ type: "looks", looks })
		const used = new Set(looks.flatMap(([, m]) => (m.texture === null ? [] : [m.texture])))
		let done = 0
		for (const index of used) {
			send({ type: "textures", done: done++, total: used.size })
			try {
				const blob = new Blob([await download(`/api/model/looks/${look.id}/${index}`)])
				const image = await createImageBitmap(blob, {
					resizeWidth: 1024,
					resizeHeight: 1024,
					resizeQuality: "medium",
					imageOrientation: "flipY",
					premultiplyAlpha: "premultiply",
				})
				send({ type: "texture", index, image }, [image])
			} catch {}
		}
		send({ type: "textures", done, total: used.size })
		send({ type: "end" })
	} catch (error) {
		send({ type: "error", message: error instanceof Error ? error.message : "FBX を読み込めませんでした。" })
	}
}

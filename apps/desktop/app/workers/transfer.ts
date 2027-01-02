import type { Look } from "../utils/looks"
import { openUrl } from "../utils/open-url"

export type TextureMessage =
	| { type: "textures"; done: number; total: number }
	| { type: "texture"; index: number; image: ImageBitmap }

export async function download(url: string, progress?: (loaded: number, total: number) => void) {
	const response = await openUrl(url)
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

export async function sendTextures(
	id: string,
	looks: (Pick<Look, "texture"> | null)[],
	size: number,
	send: (message: TextureMessage, transfer?: Transferable[]) => void,
) {
	const used = new Set(looks.flatMap((look) => look?.texture ?? []))
	let done = 0
	for (const index of used) {
		send({ type: "textures", done: done++, total: used.size })
		try {
			const blob = new Blob([await download(`/api/model/looks/${id}/${index}`)])
			const image = await createImageBitmap(blob, {
				resizeWidth: size,
				resizeHeight: size,
				resizeQuality: "medium",
				imageOrientation: "flipY",
				premultiplyAlpha: "premultiply",
			})
			send({ type: "texture", index, image }, [image])
		} catch {}
	}
	send({ type: "textures", done, total: used.size })
}

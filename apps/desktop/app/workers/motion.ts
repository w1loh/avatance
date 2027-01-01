import { readMotions, type LoadedMotion } from "../utils/motion/read"

export type MotionMessage = { motions: LoadedMotion[] } | { error: string }

self.onmessage = async ({ data: file }: MessageEvent<File>) => {
	let message: MotionMessage
	try {
		message = { motions: readMotions(file.name, new Uint8Array(await file.arrayBuffer())) }
	} catch (error) {
		const known = error instanceof Error && error.constructor === Error
		message = { error: known ? error.message : "ファイルを読み取れませんでした。" }
	}
	postMessage(message)
}

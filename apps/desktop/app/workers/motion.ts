import type { PackedRecording } from "~~/shared/types"
import { readMotions } from "../utils/motion/read"
import { pack } from "../utils/recording"

export interface PackedMotion {
	name: string
	still: boolean
	recording: PackedRecording
}
export type MotionMessage = { motions: PackedMotion[] } | { error: string }

self.onmessage = async ({ data: file }: MessageEvent<File>) => {
	let message: MotionMessage
	try {
		const found = readMotions(file.name, new Uint8Array(await file.arrayBuffer()))
		message = {
			motions: found.map(({ label, still, recording }) => ({ name: label, still, recording: pack(recording) })),
		}
	} catch (error) {
		const known = error instanceof Error && error.constructor === Error
		message = { error: known ? error.message : "ファイルを読み取れませんでした。" }
	}
	postMessage(message)
}

import { TAKE } from "~/utils/motion/perform"
import type { LoadedMotion } from "~/utils/motion/read"
import { MOTIONS, type Motion } from "~/utils/motions"
import type { Recording } from "~/utils/recording"
import type { MotionMessage } from "~/workers/motion"

export interface OwnMotion extends Motion {
	recording: Recording
}

const MAX_SIZE = 256 * 1024 * 1024
const own = shallowRef<OwnMotion[]>([])
const motions = computed<(Motion | OwnMotion)[]>(() => [...MOTIONS, ...own.value])
let count = 0

function read(file: File): Promise<LoadedMotion[]> {
	const worker = new Worker(new URL("../workers/motion.ts", import.meta.url), { type: "module" })
	const { promise, resolve, reject } = Promise.withResolvers<LoadedMotion[]>()
	worker.onerror = () => reject(new ApiError("ファイルを読み取れませんでした。"))
	worker.onmessage = ({ data }: MessageEvent<MotionMessage>) =>
		"error" in data ? reject(new ApiError(data.error)) : resolve(data.motions)
	worker.postMessage(file)
	return promise.finally(() => worker.terminate())
}

async function load(file: File): Promise<string> {
	if (file.size > MAX_SIZE) throw new ApiError("ファイルが大きすぎます。")
	const added = (await read(file)).map(({ label, still, recording }): OwnMotion => {
		const id = `own:${count++}`
		const takes = new Map([[id, recording.takes.get(TAKE)!]])
		return { id, label, still, recording: { ...recording, takes } }
	})
	own.value = [...own.value, ...added]
	return added[0]!.id
}

export const useMotionFiles = () => ({ motions, load })

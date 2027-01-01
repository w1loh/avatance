import type { Recording } from "../recording"
import { readAnimMotions } from "./anim"
import { readBvhMotions } from "./bvh"
import { readFbxMotions } from "./fbx"
import { isMotionKind, MOTION_FILES, type MotionKind } from "./files"
import { readGltfMotions } from "./gltf"
import { record, type Performance } from "./perform"

const decode = (data: Uint8Array) => new TextDecoder().decode(data)
const READERS: Record<MotionKind, (data: Uint8Array) => [name: string, Performance][]> = {
	anim: (data) => readAnimMotions(decode(data)),
	bvh: (data) => readBvhMotions(decode(data)),
	fbx: readFbxMotions,
	glb: readGltfMotions,
	vrma: readGltfMotions,
}

export interface LoadedMotion {
	label: string
	still: boolean
	recording: Recording
}

export function readMotions(file: string, data: Uint8Array): LoadedMotion[] {
	const [, name = file, ending = ""] = file.match(/^(.*)\.([^.]+)$/) ?? []
	const kind = ending.toLowerCase()
	if (!isMotionKind(kind)) throw new Error(`対応している形式は ${MOTION_FILES.join("、")} です。`)
	const found = READERS[kind](data)
	if (!found.length) throw new Error("動きが入っていません。")
	return found.map(([take, performance]) => ({
		label: found.length > 1 && take ? take : name,
		still: performance.length <= 0.1,
		recording: record(performance),
	}))
}

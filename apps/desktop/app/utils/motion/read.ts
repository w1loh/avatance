import type { Recording } from "../recording"
import { readAnimMotions } from "./anim"
import { readBvhMotions } from "./bvh"
import { readFbxMotions } from "./fbx"
import { readGltfMotions } from "./gltf"
import { record, type Performance } from "./perform"

const decode = (data: Uint8Array) => new TextDecoder().decode(data)
const READERS: Record<string, (data: Uint8Array) => [name: string, Performance][]> = {
	anim: (data) => readAnimMotions(decode(data)),
	bvh: (data) => readBvhMotions(decode(data)),
	fbx: readFbxMotions,
	glb: readGltfMotions,
	vrma: readGltfMotions,
}

export const MOTION_FILES = Object.keys(READERS).map((kind) => `.${kind}`)

export interface LoadedMotion {
	label: string
	still: boolean
	recording: Recording
}

export function readMotions(file: string, data: Uint8Array): LoadedMotion[] {
	const [, name = file, kind = ""] = file.match(/^(.*)\.([^.]+)$/) ?? []
	const read = READERS[kind.toLowerCase()]
	if (!read) throw new Error(`対応している形式は ${MOTION_FILES.join("、")} です。`)
	const found = read(data)
	if (!found.length) throw new Error("動きが入っていません。")
	return found.map(([take, performance]) => ({
		label: found.length > 1 && take ? `${name}（${take}）` : name,
		still: performance.length <= 0.1,
		recording: record(performance),
	}))
}

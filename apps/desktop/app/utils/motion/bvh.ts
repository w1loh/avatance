import { chain, translation, turn, type Mat, type Vec } from "../matrix"
import type { Bone } from "../model-file"
import { perform, type Performance } from "./perform"

interface Joint extends Bone {
	offset: Vec
	channels: [name: string, column: number][]
}

const PLANES: Record<string, [number, number]> = { X: [1, 2], Y: [2, 0], Z: [0, 1] }
const broken = () => new Error("BVH 形式を読み取れません。")

function hierarchy(words: string[]): { joints: Joint[]; width: number; next: number } {
	const joints: Joint[] = []
	const open: number[] = []
	let width = 0
	let at = words.indexOf("ROOT")
	for (; at >= 0 && at < words.length && words[at] !== "MOTION"; at++) {
		const word = words[at]
		if (word === "ROOT" || word === "JOINT" || word === "End") {
			const start = words.indexOf("{", at)
			if (start < 0) throw broken()
			const name = word === "End" ? "" : words.slice(at + 1, start).join(" ")
			joints.push({ name, parent: open.at(-1) ?? -1, position: [0, 0, 0], offset: [0, 0, 0], channels: [] })
			open.push(joints.length - 1)
			at = start
		} else if (word === "}") open.pop()
		else if (word === "OFFSET") {
			const joint = joints[open.at(-1)!]
			if (!joint) throw broken()
			joint.offset = words.slice(at + 1, at + 4).map(Number) as Vec
			const above = joints[joint.parent]?.position ?? [0, 0, 0]
			joint.position = joint.offset.map((v, i) => v + above[i]!) as Vec
			at += 3
		} else if (word === "CHANNELS") {
			const count = Number(words[at + 1])
			const joint = joints[open.at(-1)!]
			if (!joint || !(count >= 0 && count <= 9)) throw broken()
			joint.channels = words.slice(at + 2, at + 2 + count).map((name) => [name, width++])
			at += 1 + count
		}
	}
	if (!joints.length || words[at] !== "MOTION") throw broken()
	return { joints, width, next: at }
}

export function readBvhMotions(text: string): [name: string, Performance][] {
	const words = text.split(/\s+/)
	const { joints, width, next } = hierarchy(words)
	const frames = Number(words[words.indexOf("Frames:", next) + 1])
	const clock = words.indexOf("Time:", next)
	const step = Number(words[clock + 1])
	const values = Float32Array.from(words.slice(clock + 2, clock + 2 + frames * width), Number)
	if (clock < 0 || !(frames > 0) || !(step > 0) || values.length < frames * width || values.some(Number.isNaN))
		throw broken()
	const at = (time: number) => {
		const row = Math.min(Math.round(time / step), frames - 1) * width
		const known: Mat[] = []
		return function world(index: number): Mat {
			const { parent, offset, channels } = joints[index]!
			const place: Vec = channels.some(([name]) => name.endsWith("position")) ? [0, 0, 0] : [...offset]
			const turns: Mat[] = []
			for (const [name, column] of channels) {
				const value = values[row + column]!
				if (name.endsWith("position")) place["XYZ".indexOf(name[0]!)] = value
				else turns.push(turn((value * Math.PI) / 180, ...PLANES[name[0]!]!))
			}
			known[index] ??= chain(...(parent < 0 ? [] : [world(parent)]), translation(place), ...turns)
			return known[index]
		}
	}
	const rest = (bone: number) => translation(joints[bone]!.position)
	return [["", perform({ bones: joints, rest, length: (frames - 1) * step, at })]]
}

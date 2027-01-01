import type { FBXNode } from "fbx-parser"
import { bonesOf, openScene } from "../fbx"
import { child, key, nameOf, values } from "../fbx-node"
import { multiply, type Mat, type Vec } from "../matrix"
import { seek } from "../seek"
import { perform, type Performance } from "./perform"

const SECOND = 46186158000
const CHANNELS = new Set(["Lcl Translation", "Lcl Rotation", "Lcl Scaling"])
const AXES = ["d|X", "d|Y", "d|Z"]

interface Curve {
	times: number[]
	values: number[]
}

function curveOf(node: FBXNode): Curve {
	return {
		times: values(child(node, "KeyTime")).map((t) => t / SECOND),
		values: values(child(node, "KeyValueFloat")),
	}
}

function valueOf({ times, values: list }: Curve, time: number): number {
	const low = seek(times.length, (i) => times[i]!, time)
	const [from, to] = [times[low]!, times[low + 1]]
	if (to === undefined || time <= from) return list[low]!
	return list[low]! + (list[low + 1]! - list[low]!) * ((time - from) / (to - from))
}

function bindPose(objects: Map<string, FBXNode>, up: Mat): Map<string, Mat> {
	const rest = new Map<string, Mat>()
	for (const pose of objects.values()) {
		if (pose.name !== "Pose" || pose.props[2] !== "BindPose") continue
		for (const node of pose.nodes) {
			const matrix = values(child(node, "Matrix"))
			if (matrix.length === 16)
				rest.set(key(child(node, "Node")?.props[0]), multiply(up, Float64Array.from(matrix)))
		}
	}
	return rest
}

export function readFbxMotions(data: Uint8Array): [name: string, Performance][] {
	const scene = openScene(data)
	const { objects, models, connections, up, worlds, order } = scene
	const inside = new Map<string, string[]>()
	const channels = new Map<string, { curves: (Curve | undefined)[]; target?: [model: string, name: string] }>()
	const insideOf = (id: string) => {
		const found = inside.get(id) ?? []
		inside.set(id, found)
		return found
	}
	const channelOf = (id: string) => {
		const found = channels.get(id) ?? { curves: [] }
		channels.set(id, found)
		return found
	}
	for (const { props } of connections) {
		const [from, to, name] = [key(props[1]), key(props[2]), String(props[3] ?? "")]
		const [source, owner] = [objects.get(from)?.name, objects.get(to)?.name]
		if (source === "AnimationCurve" && owner === "AnimationCurveNode" && AXES.includes(name))
			channelOf(to).curves[AXES.indexOf(name)] = curveOf(objects.get(from)!)
		else if (source === "AnimationCurveNode" && models.has(to) && CHANNELS.has(name))
			channelOf(from).target = [to, name]
		else if (source === "AnimationCurveNode" || source === "AnimationLayer") insideOf(to).push(from)
	}
	const bound = bindPose(objects, up)
	const still = worlds()
	const restOf = (id: string) => bound.get(id) ?? still(id)
	const bones = bonesOf(scene, restOf)
	return [...objects]
		.filter(([, node]) => node.name === "AnimationStack")
		.flatMap(([id, node]): [string, Performance][] => {
			const moved = new Map<string, Curve[]>()
			for (const channel of inside.get(inside.get(id)?.[0] ?? "") ?? []) {
				const { curves, target } = channels.get(channel) ?? {}
				const whole = AXES.flatMap((_, axis) => (curves?.[axis]?.values.length ? [curves[axis]] : []))
				if (target && whole.length === AXES.length) moved.set(target.join("\0"), whole)
			}
			const ends = [...moved.values()].flat().map(({ times }) => [times[0]!, times.at(-1)!] as const)
			if (!ends.length) return []
			const begin = Math.min(...ends.map(([first]) => first))
			const end = Math.max(...ends.map(([, last]) => last))
			const at = (time: number) => {
				const world = worlds(
					(model, name) =>
						moved.get(`${model}\0${name}`)?.map((curve) => valueOf(curve, begin + time)) as Vec | undefined,
				)
				return (bone: number) => world(order[bone]!)
			}
			const rest = (bone: number) => restOf(order[bone]!)
			return [[nameOf(node, "AnimStack"), perform({ bones, rest, length: end - begin, at })]]
		})
}

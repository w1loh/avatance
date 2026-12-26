import type { FBXNode } from "fbx-parser"
import { child, key, nameOf, values } from "./fbx-node"

const INFLUENCES = 4

export interface Skin {
	joints: number[][]
	weights: number[][]
}

export interface Shape {
	name: string
	points: Uint32Array
	deltas: Float32Array
}

type Linked = (id: string) => FBXNode[]

const linkedAs = (linked: Linked, id: string, type: string) => linked(id).filter((node) => node.props[2] === type)

export function readSkin(geometry: string, linked: Linked, seatOf: (bone: string) => number | undefined): Skin | null {
	const joints: number[][] = []
	const weights: number[][] = []
	for (const skin of linkedAs(linked, geometry, "Skin"))
		for (const cluster of linkedAs(linked, key(skin.props[0]), "Cluster")) {
			const bone = linked(key(cluster.props[0])).find((node) => node.name === "Model")
			const seat = bone && seatOf(key(bone.props[0]))
			if (seat === undefined) continue
			const amounts = values(child(cluster, "Weights"))
			for (const [i, point] of values(child(cluster, "Indexes")).entries()) {
				if (!(amounts[i]! > 0)) continue
				;(joints[point] ??= []).push(seat)
				;(weights[point] ??= []).push(amounts[i]!)
			}
		}
	return joints.length ? { joints, weights } : null
}

export function strongest(joints: number[], weights: number[]): [joint: number, weight: number][] {
	const pairs = joints.map((joint, i): [number, number] => [joint, weights[i]!])
	if (pairs.length > INFLUENCES) pairs.sort((a, b) => b[1] - a[1]).splice(INFLUENCES)
	const total = pairs.reduce((sum, [, weight]) => sum + weight, 0)
	return pairs.map(([joint, weight]) => [joint, weight / total])
}

export const readShapes = (geometry: string, linked: Linked): Shape[] =>
	linkedAs(linked, geometry, "BlendShape")
		.flatMap((deformer) => linkedAs(linked, key(deformer.props[0]), "BlendShapeChannel"))
		.map((channel) => {
			const shape = linkedAs(linked, key(channel.props[0]), "Shape").at(-1)
			return {
				name: nameOf(channel, "SubDeformer"),
				points: Uint32Array.from(values(child(shape, "Indexes"))),
				deltas: Float32Array.from(values(child(shape, "Vertices"))),
			}
		})

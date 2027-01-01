import type { Move, MoveKey, PrefabJoint } from "../../shared/types"
import { mixIds, reference, type Block } from "./unity-yaml"

const TRANSFORMS = new Set(["4", "224"])
const PARTS = [
	["p", "m_LocalPosition", "xyz"],
	["r", "m_LocalRotation", "xyzw"],
	["s", "m_LocalScale", "xyz"],
] as const

export interface Frame {
	object: bigint
	father: bigint
	move: Move
}

export const keyOf = (property: string): MoveKey | undefined => {
	const part = PARTS.find(([, name]) => property.startsWith(`${name}.`))
	return part && (`${part[0]}${property.at(-1)!}` as MoveKey)
}

function moveOf(body: string): Move | null {
	const move: Move = {}
	for (const [short, name, axes] of PARTS) {
		const text = body.match(new RegExp(`^ {2}${name}: \\{([^}]*)\\}`, "m"))?.[1]
		if (!text) return null
		for (const axis of axes)
			move[`${short}${axis}` as MoveKey] = Number(text.match(new RegExp(`\\b${axis}: ([^,}]+)`))?.[1]) || 0
	}
	return move
}

export function framesOf(found: Block[]): Map<bigint, Frame> {
	const frames = new Map<bigint, Frame>()
	for (const { type, id, body, stripped } of found) {
		const move = TRANSFORMS.has(type) && !stripped ? moveOf(body) : null
		if (!move) continue
		const object = reference(body, "m_GameObject")?.id ?? 0n
		frames.set(id, { object, father: reference(body, "m_Father")?.id ?? 0n, move })
	}
	return frames
}

export function newAliases(found: Block[]) {
	const aliases = new Map<bigint, bigint>()
	for (const { id, body, stripped } of found) {
		if (!stripped) continue
		const source = reference(body, "m_CorrespondingSourceObject")?.id
		const instance = reference(body, "m_PrefabInstance")?.id
		if (source && instance) aliases.set(id, mixIds(source, instance))
	}
	return (id: bigint) => aliases.get(id) ?? id
}

interface Placed {
	frames: Map<bigint, Frame>
	moves: Map<bigint, Move>
	names: Map<bigint, string>
}

export function newJoints({ frames, moves, names }: Placed) {
	const joints: PrefabJoint[] = []
	const seats = new Map<bigint, number>()
	const seat = (start: bigint): number => {
		const way: bigint[] = []
		for (let at = start; at && !seats.has(at) && !way.includes(at); at = frames.get(at)?.father ?? 0n) way.push(at)
		for (const id of way.toReversed()) {
			const frame = frames.get(id)
			const father = frame?.father ?? 0n
			seats.set(id, joints.length)
			joints.push({
				name: names.get(frame?.object ?? 0n) ?? "",
				parent: father ? (seats.get(father) ?? null) : null,
				link: frame ? null : String(id),
				move: { ...frame?.move, ...moves.get(id) },
			})
		}
		return seats.get(start)!
	}
	return { joints, seat }
}

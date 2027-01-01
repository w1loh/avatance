import type { Move, MoveKey, PrefabJoint } from "../../shared/types"
import { mixIds, reference, TRANSFORMS, type Block } from "../../shared/unity-yaml"

export const MAX_PARENTS = 256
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

export function readHierarchy(found: Block[], resolve: (id: bigint) => bigint) {
	const transforms = new Map<bigint, { object: bigint; father: bigint }>()
	const frames = new Map<bigint, Frame>()
	const byObject = new Map<bigint, bigint>()
	for (const { type, id, body } of found) {
		if (!TRANSFORMS.has(type)) continue
		const object = reference(body, "m_GameObject")?.id ?? 0n
		const father = reference(body, "m_Father")?.id ?? 0n
		const move = moveOf(body)
		transforms.set(id, { object, father })
		byObject.set(object, id)
		if (move) frames.set(id, { object, father: resolve(father), move })
	}
	const above = (transform: bigint) => {
		const objects = new Set<bigint>()
		for (
			let at = transforms.get(transform);
			at && !objects.has(at.object) && objects.size < MAX_PARENTS;
			at = transforms.get(at.father)
		)
			objects.add(at.object)
		return [...objects]
	}
	return {
		frames,
		above,
		transformOf: (object: bigint) => byObject.get(object),
		around: (object: bigint) => [...new Set([object, ...above(byObject.get(object) ?? 0n)])],
	}
}
export type Hierarchy = ReturnType<typeof readHierarchy>

interface Placed {
	frames: Map<bigint, Frame>
	moves: Map<bigint, Move>
	names: Map<bigint, string>
}

export const transformsOf = (frames: Map<bigint, Frame>) => new Map([...frames].map(([id, { object }]) => [object, id]))

export function newJoints({ frames, moves, names }: Placed) {
	const joints: PrefabJoint[] = []
	const seats = new Map<bigint, number>()
	const seat = (start: bigint): number => {
		const way = new Set<bigint>()
		for (let at = start; at && !seats.has(at) && !way.has(at); at = frames.get(at)?.father ?? 0n) way.add(at)
		for (const id of [...way].reverse()) {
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
	const transforms = transformsOf(frames)
	return { joints, seat, seatObject: (object: bigint) => seat(transforms.get(object) ?? object) }
}

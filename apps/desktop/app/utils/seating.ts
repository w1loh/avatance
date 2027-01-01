import type { PrefabModel } from "../../shared/types"
import type { Casting } from "./casting"
import { crc32 } from "./crc32"
import { chain, identity, invert, mirrored, transform, type Mat } from "./matrix"
import type { Bone, FileMesh, ModelFile } from "./model-file"
import { pathsOf, sized, type Anchor, type Placer } from "./placing"

const NEAR = { turn: 1e-3, shift: 2e-2 }

export type Seats = Map<number, Anchor>
export interface Seating {
	seats: Seats
	named: boolean
}

export function seatIn(sets: Seating[], wanted: Seats, named: boolean): Seating {
	for (const set of sets) {
		if ([...wanted].some(([bone, anchor]) => (set.seats.get(bone) ?? anchor) !== anchor)) continue
		for (const [bone, anchor] of wanted) set.seats.set(bone, anchor)
		return set
	}
	const set = { seats: new Map(wanted), named }
	sets.push(set)
	return set
}

export function seatsOf(placer: Placer, { mesh, use }: Casting, model: PrefabModel, file: ModelFile): Seats {
	const seats: Seats = new Map()
	const put = (bone: number, anchor: Anchor | null | undefined) => {
		if (anchor && bone >= 0 && !seats.has(bone)) seats.set(bone, anchor)
	}
	if (!use) return seats
	if (use.mesh === null) {
		for (const [bone, anchor] of placer.bonesIn(use, model, file).entries()) put(bone, anchor)
		return seats
	}
	const joints = use.bones.map((joint) => placer.jointAt(joint))
	if (!mesh.skin || !use.bones.length) put(mesh.node, use.node === null ? null : placer.jointAt(use.node))
	if (mesh.id !== undefined) {
		for (const [i, anchor] of joints.entries()) put(mesh.node + 1 + i, anchor)
		return seats
	}
	const byName = new Map(joints.toReversed().flatMap((anchor) => (anchor ? [[anchor.name, anchor]] : [])))
	for (const [bone, { name }] of file.bones.entries()) put(bone, byName.get(name))
	return seats
}

export function swappedSeats(
	placer: Placer,
	{ mesh, use }: Casting,
	model: PrefabModel,
	file: ModelFile,
	target: FileMesh,
	to: ModelFile,
): Seats {
	const anchors = placer.bonesIn(use!, model, file)
	const byHash = new Map(pathsOf(file).map((path, i) => [crc32(path.join("/")), anchors[i]!]))
	const byName = new Map(anchors.toReversed().map((anchor) => [anchor.name, anchor]))
	const seats: Seats = new Map()
	for (const [bone, { hash, name }] of to.bones.entries()) {
		const anchor = target.id === undefined ? byName.get(name) : byHash.get(hash ?? -1)
		if (anchor) seats.set(bone, anchor)
	}
	const own = anchors[mesh.node]
	if (!target.skin && own) seats.set(target.node, own)
	return seats
}

const isStill = (m: Mat) => {
	const still = identity()
	return m.every((v, i) => Math.abs(v - still[i]!) < (i >= 12 ? NEAR.shift : NEAR.turn))
}

export function settle(
	{ bones }: ModelFile,
	size: number,
	{ seats, named }: Seating,
): { bones: Bone[]; moves: Mat[] | null } {
	const moves: Mat[] = []
	for (const [i, { world, parent }] of bones.entries()) {
		const anchor = seats.get(i)
		const back = anchor && invert(sized(world, size))
		moves[i] = back ? chain(mirrored(anchor.world), back) : (moves[parent] ?? identity())
	}
	const owners = new Map([...seats].map(([bone, anchor]) => [anchor, bone]))
	const parentOf = (i: number) => {
		for (let at = seats.get(i)?.above; at; at = at.above) {
			const found = owners.get(at)
			if (found !== undefined && found !== i) return found
		}
		return -1
	}
	return {
		bones: bones.map(({ name, parent, position }, i) => ({
			name: named ? name : (seats.get(i)?.name ?? name),
			parent: named ? parent : parentOf(i),
			position: transform(moves[i]!, position[0] * size, position[1] * size, position[2] * size),
		})),
		moves: moves.every(isStill) ? null : moves,
	}
}

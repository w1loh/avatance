import { chain, identity, invert, mirrored, transform, type Mat } from "./matrix"
import type { Bone, ModelFile } from "./model-file"
import { sized, type Anchor } from "./placing"

const NEAR = { turn: 1e-3, shift: 2e-2 }

type Seats = Map<number, Anchor>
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

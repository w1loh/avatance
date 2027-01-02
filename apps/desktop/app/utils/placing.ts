import type { Graft, Move, PrefabLook, PrefabModel, PrefabUse } from "../../shared/types"
import {
	chain,
	determinant,
	fromQuaternion,
	identity,
	invert,
	mirrored,
	scaling,
	translation,
	type Mat,
	type Vec,
} from "./matrix"
import type { ModelFile } from "./model-file"
import { turnOf } from "./quaternion"
import type { Spot } from "./reaction"
import { mixId, newFinder } from "./unity-id"

const CENTIMETERS = 100
const MAX_DEPTH = 1000
const PRECISION = 100

export interface Anchor {
	name: string
	above: Anchor | null
	world: Mat
}

type LinkType = "Transform" | "GameObject"
type Links = Map<string, { use: PrefabUse; model: PrefabModel; file: ModelFile; bone: number }>

const AXES = ["x", "y", "z"] as const
const turns = (move: Move) => Object.keys(move).some((key) => key.startsWith("r"))

function adjusted(local: Mat, move: Move | undefined): Mat {
	if (!move || !Object.keys(move).length) return local
	const sizes = [0, 4, 8].map((at) => Math.hypot(local[at]!, local[at + 1]!, local[at + 2]!)) as Vec
	if (determinant(local) < 0) sizes[0] = -sizes[0]
	const turned = chain(local, scaling(sizes.map((v) => 1 / (v || 1)) as Vec))
	const [x, y, z, w] = turnOf(turned)
	return chain(
		translation(AXES.map((axis, i) => (move[`p${axis}`] ?? local[12 + i]! / CENTIMETERS) * CENTIMETERS) as Vec),
		turns(move) ? fromQuaternion([move.rx ?? x, move.ry ?? y, move.rz ?? z, move.rw ?? w]) : rotationOf(turned),
		scaling(AXES.map((axis, i) => move[`s${axis}`] ?? sizes[i]!) as Vec),
	)
}

function rotationOf(m: Mat): Mat {
	const out = Float64Array.from(m)
	out.set([0, 0, 0], 12)
	return out
}

function upright(m: Mat): Mat {
	const [x, z] = [m[0]!, m[2]!]
	const size = Math.hypot(x, z)
	const out = rotationOf(m)
	if (size < Math.abs(m[1]!)) return out
	const turn = identity()
	turn.set([x / size, 0, -z / size], 0)
	turn.set([z / size, 0, x / size], 8)
	return chain(turn, out)
}

const scaleOnly = ({ sx, sy, sz }: Move): Move =>
	Object.fromEntries(Object.entries({ sx, sy, sz }).filter(([, value]) => value !== undefined))

export function sized(world: Mat, size: number): Mat {
	const out = Float64Array.from(world)
	for (const i of [12, 13, 14]) out[i] = out[i]! * size
	return out
}

export function pathsOf({ bones, collapsed }: Pick<ModelFile, "bones" | "collapsed">): string[][] {
	const paths: string[][] = []
	for (const [i, { name, parent }] of bones.entries())
		paths[i] = parent < 0 ? (collapsed ? [] : [name]) : [...paths[parent]!, name]
	return paths
}

export function newPlacer(
	{ joints, models, grafts }: Pick<PrefabLook, "joints" | "models" | "grafts">,
	files: (ModelFile | null)[],
	isScene = false,
) {
	const placed = new Map<number, Anchor | null>()
	const inside = new Map<PrefabUse, Anchor[]>()
	const places = new Map<PrefabUse, string>()
	const linked = new Map<LinkType, Links>()

	function links(type: LinkType): Links {
		const known = linked.get(type)
		if (known) return known
		const found: Links = new Map()
		linked.set(type, found)
		for (const [i, model] of models.entries()) {
			const file = files[i]
			const uses = model.uses.filter((use) => use.mesh === null)
			if (!file || !uses.length) continue
			const idOf = newFinder(model.ids)
			const ids = pathsOf(file).map((path) => idOf(type, path))
			for (const use of uses) {
				const link = (id: string, bone: number) => found.set(mixId(id, use.key), { use, model, file, bone })
				if (!file.collapsed) link(idOf(type, []), -1)
				for (const [bone, id] of ids.entries()) link(id, bone)
			}
		}
		return found
	}

	function jointAt(index: number, depth = 0): Anchor | null {
		const known = placed.get(index)
		if (known !== undefined) return known
		const joint = joints[index]
		if (!joint || depth > MAX_DEPTH) return null
		placed.set(index, null)
		const found = find(joint, depth)
		placed.set(index, found)
		return found
	}
	function find({ name, parent, link, move }: PrefabLook["joints"][number], depth: number): Anchor | null {
		if (link !== null) {
			const target = links("Transform").get(link)
			if (!target) return null
			const { bone, file, use, model } = target
			const anchors = bonesIn(use, model, file, depth + 1)
			return anchors[bone + 1] ?? null
		}
		const local = adjusted(identity(), move)
		if (parent === null) return { name, above: null, world: isScene ? local : upright(local) }
		const above = jointAt(parent, depth + 1)
		return above && { name, above, world: chain(above.world, local) }
	}

	function bonesIn(use: PrefabUse, { ids, scale }: PrefabModel, file: ModelFile, depth = 0): Anchor[] {
		const known = inside.get(use)
		if (known) return known
		const idOf = newFinder(ids)
		const size = file.unit * scale
		const base = use.base === null ? null : jointAt(use.base, depth + 1)
		const moveOf = (path: string[]) => {
			const move = use.moves[idOf("Transform", path)]
			return move && !isScene && !path.length && use.base === null ? scaleOnly(move) : move
		}
		const above = base?.world ?? identity()
		const root: Anchor = {
			name: "",
			above: base,
			world: file.collapsed ? above : chain(above, adjusted(identity(), moveOf([]))),
		}
		const anchors = [root]
		inside.set(use, anchors)
		const worlds = file.bones.map(({ world }) => mirrored(sized(world, size)))
		for (const [i, path] of pathsOf(file).entries()) {
			const { name, parent } = file.bones[i]!
			const over = parent < 0 ? null : invert(worlds[parent]!)
			const local = over ? chain(over, worlds[i]!) : worlds[i]!
			const up = anchors[parent + 1]!
			anchors.push({ name, above: up, world: chain(up.world, adjusted(local, moveOf(path))) })
		}
		return anchors
	}
	function placeOf(use: PrefabUse, model: PrefabModel, file: ModelFile): string {
		const known = places.get(use)
		if (known !== undefined) return known
		const anchors =
			use.mesh === null
				? bonesIn(use, model, file)
				: [use.node ?? -1, ...use.bones].map((joint) => jointAt(joint))
		const place = anchors
			.map((anchor) => (anchor ? Array.from(anchor.world, (v) => Math.round(v * PRECISION)).join() : ""))
			.join("|")
		places.set(use, place)
		return place
	}
	function spotAt(id: string): Spot | null {
		const target = links("Transform").get(id) ?? links("GameObject").get(id)
		if (!target || target.use.gone) return null
		const { use, model, file, bone } = target
		const idOf = newFinder(model.ids)
		const top = use.path.length ? use.path : [""]
		const below = pathsOf(file)[bone] ?? []
		const hidden = Array.from({ length: below.length + 1 }, (_, depth) =>
			use.hidden.includes(idOf("GameObject", below.slice(0, depth))) ? [top.length - 1 + depth] : [],
		)
		return { path: [...top, ...below], off: [...use.off, ...hidden.flat()] }
	}
	const grafted = new Map<Anchor, Graft>()
	for (const graft of grafts) {
		const anchor = jointAt(graft.joint)
		if (anchor) grafted.set(anchor, graft)
	}
	function graftAbove(anchor: Anchor): { graft: Graft; at: Anchor } | null {
		for (let at: Anchor | null = anchor; at; at = at.above) {
			const graft = grafted.get(at)
			if (graft) return { graft, at }
		}
		return null
	}
	return {
		placeOf,
		spotAt,
		graftAbove,
		jointAt: (index: number) => jointAt(index),
		bonesIn: (use: PrefabUse, model: PrefabModel, file: ModelFile) => bonesIn(use, model, file).slice(1),
	}
}
export type Placer = ReturnType<typeof newPlacer>

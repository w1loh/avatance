import type { LookMaterial, MeshSwap, PrefabLook, PrefabModel } from "../../shared/types"
import { castIn, meshIdOf, type Casting } from "./casting"
import { bindClips, type Actor, type BoundClip } from "./clip"
import { matchLooks, type Look } from "./looks"
import { addBones, addMesh, finish, newBuilder, trianglesOf, type Model } from "./mesh"
import { openModel, type ModelFile } from "./model-file"
import { newPlacer } from "./placing"
import { dyed, rulesOf, type Rule } from "./reaction"
import { restOf } from "./reactor"
import { seatIn, seatsOf, settle, swappedSeats, type Seating, type Seats } from "./seating"
import { statOf, type MeshStat } from "./stats"

const NO_MESH = ""

export interface PrefabScene {
	model: Model
	looks: [string, Look][]
	actors: Actor[]
	clips: BoundClip[]
	rules: Rule[]
	stats: MeshStat[]
	unread: number
}

interface Role {
	cast: Casting
	model: number
	seating: Seating
}

export function castAll(look: PrefabLook, files: (ModelFile | null)[], isScene = false) {
	const { models } = look
	const placer = newPlacer(look, files, isScene)
	const seatings: Seating[][] = models.map(() => [])
	const roles: Role[] = []
	let unread = 0
	const join = (cast: Casting, model: number, seats: Seats) => {
		const seating = seatIn(seatings[model]!, seats, cast.mesh.id === undefined)
		roles.push({ cast, model, seating })
	}
	const swap = (cast: Casting, { model: at, mesh: id }: MeshSwap, model: PrefabModel, file: ModelFile) => {
		if (id === NO_MESH) return
		const to = at === null ? null : files[at]
		const mesh = to?.meshes.find((m) => meshIdOf(m, models[at!]!.ids) === id)
		if (!to || !mesh) {
			unread += cast.copies
			return
		}
		const shapes = mesh.shapes.map((shape) => shape.name)
		const swapped = { ...cast, mesh, actor: { ...cast.actor, shapes } }
		join(swapped, at!, swappedSeats(placer, cast, model, file, mesh, to))
	}
	for (const [i, model] of models.entries()) {
		const file = files[i]
		if (!file) {
			unread += model.uses.filter((use) => !use.gone).length
			continue
		}
		const found = castIn(file, model, (use) => placer.placeOf(use, model, file), isScene ? Infinity : undefined)
		unread += found.unread
		for (const cast of found.casts)
			if (cast.swap) swap(cast, cast.swap, model, file)
			else join(cast, i, seatsOf(placer, cast, model, file))
	}
	return { placer, roles, seatings, unread }
}

export function tryOpen(data: Uint8Array): ModelFile | Error {
	try {
		return openModel(data)
	} catch (error) {
		return error instanceof Error ? error : new Error(String(error))
	}
}

export function newGuesser(materials: LookMaterial[]) {
	const guessed = new Map<string, number>()
	return (name: string) => {
		const index = guessed.get(name) ?? materials.findIndex((m) => m === matchLooks([name], materials).get(name))
		guessed.set(name, index)
		return index
	}
}

export function readPrefabScene(look: PrefabLook, data: Uint8Array[]): PrefabScene {
	const { models, materials } = look
	const opened = data.map(tryOpen)
	const files = opened.map((file) => (file instanceof Error ? null : file))
	const broken = opened.find((file) => file instanceof Error)
	if (broken && !files.some(Boolean)) throw broken
	const { placer, roles, seatings, unread } = castAll(look, files)
	const actors = roles.map(({ cast }) => cast.actor)
	const rules = rulesOf(look.reactions, placer.spotAt)
	const rest = () => restOf([{ actors, rules }])
	let { frames, active } = rest()
	if (!frames[0]!.shown.some(Boolean)) {
		for (const actor of actors) Object.assign(actor, { off: [], enabled: true })
		;({ frames, active } = rest())
	}
	const dye = dyed(actors[0]?.path[0] ?? "", active)
	const out = newBuilder()
	const looks = new Map<string, Look>()
	const guess = newGuesser(materials)
	const sizes = files.map((file, i) => (file?.unit ?? 1) * models[i]!.scale)
	const settled = new Map(
		seatings.flatMap((sets, i) =>
			sets.map((seating) => {
				const { bones, moves } = settle(files[i]!, sizes[i]!, seating, placer)
				return [seating, { base: addBones(out, bones), moves }]
			}),
		),
	)
	const stats = roles.map(({ cast: { mesh, slots, copies, actor }, model, seating }) => {
		const names = mesh.materials.map((name, at) => {
			const slot = mesh.order.indexOf(at)
			const index = dye(actor, slot, slots[slot] ?? models[model]!.remap[name] ?? guess(name))
			const found = materials[index]
			const part = found ? `look:${index}` : `name:${name}`
			if (found) looks.set(part, found)
			return part
		})
		const { base, moves } = settled.get(seating)!
		addMesh(out, mesh, names, base, sizes[model], moves)
		return statOf(mesh, trianglesOf(out), slots.length, copies)
	})
	return {
		model: finish(out, frames[0]!.shown),
		looks: [...looks],
		actors,
		clips: bindClips(look.clips, actors),
		rules,
		stats,
		unread,
	}
}

import { actorKey, adjust, frameOf, poseOf, valueAt, type Actor, type Edits, type Frame, type Posed } from "./clip"
import { keyOf, keysOf, stepsOf, type Rule, type Target } from "./reaction"

const MAX_PASSES = 8

export interface Wearer {
	actors: Actor[]
	rules?: Rule[]
	edits?: Edits
}
type Objects = Map<string, boolean>[]
interface Seat {
	wearer: number
	actor: number
}

function prepare({ actors, rules = [], edits }: Wearer, index: number) {
	const seats = new Map<string, number[]>()
	for (const [i, actor] of actors.entries()) {
		const key = actorKey(actor)
		seats.set(key, [...(seats.get(key) ?? []), i])
	}
	return {
		actors,
		edits,
		seats,
		steps: actors.map(({ path }) => stepsOf(path)),
		rules: rules.map((rule) => ({ rule, steps: stepsOf(rule.path), from: index ? 0 : 1 })),
	}
}
type Worn = ReturnType<typeof prepare>

function newAim(all: Worn[]) {
	const top = all[0]?.actors[0]?.path[0] ?? ""
	const keysAt = (self: number, target: Target): [wearer: number, key: string][] => {
		if (target.own !== null) return [[self, target.own]]
		return [
			...keysOf(target, top).map((key): [number, string] => [0, key]),
			...all.slice(1).map((_, i): [number, string] => [i + 1, target.path]),
		]
	}
	const actorsAt = (self: number, target: Target): Seat[] =>
		keysAt(self, target).flatMap(([wearer, key]) =>
			(all[wearer]!.seats.get(key) ?? []).map((actor) => ({ wearer, actor })),
		)
	return { keysAt, actorsAt }
}
type Aim = ReturnType<typeof newAim>

function newSwitches(all: Worn[], { keysAt }: Aim) {
	const startOf = (posed: Posed[]): Objects =>
		all.map(({ rules, steps }, index) => {
			const objects = new Map<string, boolean>()
			for (const { rule, steps: own } of rules)
				for (const [depth, key] of own.entries()) objects.set(key, !rule.off.includes(depth))
			for (const [i, keys] of steps.entries())
				for (const [depth, key] of keys.entries()) objects.set(key, !posed[index]!.off[i]!.has(depth))
			return objects
		})
	const edited = (objects: Objects) => {
		for (const [index, { edits }] of all.entries())
			for (const [key, on] of edits?.shown ?? []) {
				if (on) for (const step of stepsOf(key.split("/"))) objects[index]!.set(step, true)
				else objects[index]!.set(key, false)
			}
		return objects
	}
	const activeIn = (objects: Objects) =>
		all.flatMap(({ rules }, self) =>
			rules.flatMap(({ rule, steps, from }) => {
				const isOn = rule.on && steps.slice(from).every((key) => objects[self]!.get(key) !== false)
				return isOn === rule.inverted ? [] : [{ self, rule }]
			}),
		)
	const switched = (start: Objects, active: ReturnType<typeof activeIn>) => {
		const objects = start.map((map) => new Map(map))
		for (const { self, rule } of active)
			for (const effect of rule.effects) {
				if (effect.kind !== "object") continue
				for (const [wearer, key] of keysAt(self, effect.target!))
					if (objects[wearer]!.has(key)) objects[wearer]!.set(key, effect.active)
			}
		return edited(objects)
	}
	return (posed: Posed[]) => {
		const start = startOf(posed)
		let objects = switched(start, [])
		let active = activeIn(objects)
		for (let pass = 0; pass < MAX_PASSES; pass++) {
			objects = switched(start, active)
			const before = active
			active = activeIn(objects)
			if (active.length === before.length && active.every(({ rule }, i) => rule === before[i]!.rule)) break
		}
		return { objects, active }
	}
}

function syncsOf(all: Worn[], { actorsAt }: Aim) {
	const linksOf = (self: number, { path, effects }: Rule) =>
		effects.flatMap((effect) => {
			const [from] = effect.kind === "sync" ? actorsAt(self, effect.target!) : []
			if (effect.kind !== "sync" || !from) return []
			const source = all[from.wearer]!.actors[from.actor]!.shapes.indexOf(effect.name)
			return (all[self]!.seats.get(keyOf(path)) ?? []).flatMap((actor) => {
				const shape = all[self]!.actors[actor]!.shapes.indexOf(effect.local)
				return source < 0 || shape < 0
					? []
					: [{ from, source, to: { wearer: self, actor }, shape, curve: effect.curve, local: effect.local }]
			})
		})
	return all.flatMap(({ rules }, self) => rules.flatMap(({ rule }) => linksOf(self, rule)))
}

function applySyncs(all: Worn[], syncs: ReturnType<typeof syncsOf>, frames: Frame[]) {
	for (let pass = 0; pass < MAX_PASSES; pass++) {
		let changed = false
		for (const { from, source, to, shape, curve, local } of syncs) {
			const { actors, edits } = all[to.wearer]!
			if (edits?.weights.get(actorKey(actors[to.actor]!))?.has(local)) continue
			const weight = frames[from.wearer]!.weights[from.actor]![source]!
			const value = curve ? valueAt(curve, weight) : weight
			const weights = frames[to.wearer]!.weights[to.actor]!
			if (weights[shape] === value) continue
			weights[shape] = value
			changed = true
		}
		if (!changed) break
	}
}

export function newReactor(wearers: Wearer[]) {
	const all = wearers.map(prepare)
	const aim = newAim(all)
	const settle = newSwitches(all, aim)
	const syncs = syncsOf(all, aim)
	const isIdle = all.every(({ rules }) => !rules.length)
	const finished = (posed: Posed, index: number) => {
		const { actors, edits } = all[index]!
		const frame = frameOf(posed)
		return edits ? adjust(frame, actors, edits) : frame
	}

	return function react(posed: Posed[]): { frames: Frame[]; active: Rule[] } {
		if (isIdle) return { frames: posed.map(finished), active: [] }
		const { objects, active } = settle(posed)
		const changed = posed.map(({ enabled, weights }, index): Posed => ({
			enabled,
			weights: weights.map((list) => [...list]),
			off: all[index]!.steps.map(
				(keys) => new Set(keys.flatMap((key, depth) => (objects[index]!.get(key) === false ? [depth] : []))),
			),
		}))
		for (const { self, rule } of active)
			for (const effect of rule.effects) {
				if (effect.kind !== "shape") continue
				for (const { wearer, actor } of aim.actorsAt(self, effect.target!)) {
					const shape = all[wearer]!.actors[actor]!.shapes.indexOf(effect.name)
					if (shape >= 0) changed[wearer]!.weights[actor]![shape] = effect.value
				}
			}
		const frames = changed.map(finished)
		applySyncs(all, syncs, frames)
		return { frames, active: active.map(({ rule }) => rule) }
	}
}
export type Reactor = ReturnType<typeof newReactor>

export const restOf = (wearers: Wearer[]) => newReactor(wearers)(wearers.map(({ actors }) => poseOf(actors)))

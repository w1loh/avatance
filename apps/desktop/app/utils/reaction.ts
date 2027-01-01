import type { Effect, EffectTarget, Place, Reaction } from "../../shared/types"
import { actorKey, adjust, frameOf, poseOf, valueAt, type Actor, type Edits, type Frame, type Posed } from "./clip"

const MAX_PASSES = 8

export interface Spot {
	path: string[]
	off: number[]
}
interface Target {
	own: string | null
	path: string
}
type Aimed<T> = T extends { target: EffectTarget | null } ? Omit<T, "target"> & { target: Target | null } : never
type RuleEffect = Aimed<Effect>

export interface Rule extends Spot {
	on: boolean
	inverted: boolean
	effects: RuleEffect[]
}

const keyOf = (path: string[]) => path.join("/")
const stepsOf = (path: string[]) => path.map((_, depth) => keyOf(path.slice(0, depth + 1)))

export function rulesOf(reactions: Reaction[], spotAt: (id: string) => Spot | null): Rule[] {
	const spotOf = ({ names, off, below }: Place): Spot | null => {
		if (below === null) return { path: names, off }
		const base = spotAt(below)
		return base && { path: [...base.path, ...names], off: [...base.off, ...off.map((d) => d + base.path.length)] }
	}
	const aim = ({ place, path }: EffectTarget): Target => {
		const own = place && spotOf(place)
		return { own: own && keyOf(own.path), path }
	}
	return reactions.flatMap(({ place, on, inverted, effects }) => {
		const spot = spotOf(place)
		if (!spot) return []
		const aimed = effects.map(
			(effect) => ({ ...effect, target: effect.target && aim(effect.target) }) as RuleEffect,
		)
		return [{ ...spot, on, inverted, effects: aimed }]
	})
}

export interface Wearer {
	actors: Actor[]
	rules?: Rule[]
	edits?: Edits
}
export type Reactor = ReturnType<typeof newReactor>

export function newReactor(wearers: Wearer[]) {
	const all = wearers.map(({ actors, rules = [], edits }, index) => {
		const seats = new Map<string, number[]>()
		for (const [i, actor] of actors.entries()) {
			const key = actorKey(actor)
			seats.set(key, [...(seats.get(key) ?? []), i])
		}
		return {
			actors,
			edits,
			seats,
			top: actors[0]?.path[0] ?? "",
			steps: actors.map(({ path }) => stepsOf(path)),
			rules: rules.map((rule) => ({ rule, steps: stepsOf(rule.path), from: index ? 0 : 1 })),
		}
	})
	const isIdle = all.every(({ rules }) => !rules.length)

	function keysAt(self: number, { own, path }: Target): [wearer: number, key: string][] {
		if (own !== null) return [[self, own]]
		const inLead = path ? `${all[0]!.top}/${path}` : all[0]!.top
		return [[0, inLead], ...all.map((_, index): [number, string] => [index, path])]
	}
	const actorsAt = (self: number, target: Target) =>
		keysAt(self, target).flatMap(([wearer, key]) =>
			(all[wearer]!.seats.get(key) ?? []).map((actor) => ({ wearer, actor })),
		)

	const syncs = all.flatMap(({ rules, seats }, self) =>
		rules.flatMap(({ rule }) =>
			rule.effects.flatMap((effect) => {
				if (effect.kind !== "sync") return []
				const [from] = actorsAt(self, effect.target!)
				if (!from) return []
				const source = all[from.wearer]!.actors[from.actor]!.shapes.indexOf(effect.name)
				return (seats.get(keyOf(rule.path)) ?? []).flatMap((actor) => {
					const shape = all[self]!.actors[actor]!.shapes.indexOf(effect.local)
					return source < 0 || shape < 0
						? []
						: [{ from, source, to: { wearer: self, actor }, shape, ...effect }]
				})
			}),
		),
	)

	function objectsOf(posed: Posed[]): Map<string, boolean>[] {
		return all.map(({ rules, steps }, index) => {
			const objects = new Map<string, boolean>()
			for (const { rule, steps: own } of rules)
				for (const [depth, key] of own.entries()) objects.set(key, !rule.off.includes(depth))
			for (const [i, keys] of steps.entries())
				for (const [depth, key] of keys.entries()) objects.set(key, !posed[index]!.off[i]!.has(depth))
			return objects
		})
	}
	function edited(objects: Map<string, boolean>[]) {
		for (const [index, { edits }] of all.entries())
			for (const [key, on] of edits?.shown ?? []) {
				if (on) for (const step of stepsOf(key.split("/"))) objects[index]!.set(step, true)
				else objects[index]!.set(key, false)
			}
		return objects
	}
	const active = (objects: Map<string, boolean>[]) =>
		all.flatMap(({ rules }, self) =>
			rules.flatMap(({ rule, steps, from }) => {
				const isOn = rule.on && steps.slice(from).every((key) => objects[self]!.get(key) !== false)
				return isOn === rule.inverted ? [] : [{ self, rule }]
			}),
		)
	function settled(posed: Posed[]) {
		const first = objectsOf(posed)
		let objects = edited(first.map((map) => new Map(map)))
		let rules = active(objects)
		for (let pass = 0; pass < MAX_PASSES; pass++) {
			const next = first.map((map) => new Map(map))
			for (const { self, rule } of rules)
				for (const effect of rule.effects)
					if (effect.kind === "object")
						for (const [wearer, key] of keysAt(self, effect.target!))
							if (next[wearer]!.has(key)) next[wearer]!.set(key, effect.active)
			objects = edited(next)
			const found = active(objects)
			const isSame = found.length === rules.length && found.every(({ rule }, i) => rule === rules[i]!.rule)
			rules = found
			if (isSame) break
		}
		return { objects, rules }
	}
	function spread(frames: Frame[]) {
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

	return function react(posed: Posed[]): { frames: Frame[]; rules: { self: number; rule: Rule }[] } {
		const finished = (one: Posed, index: number) => {
			const { actors, edits } = all[index]!
			const frame = frameOf(one)
			return edits ? adjust(frame, actors, edits) : frame
		}
		if (isIdle) return { frames: posed.map(finished), rules: [] }
		const { objects, rules } = settled(posed)
		const changed = posed.map(({ enabled, weights }, index): Posed => ({
			enabled,
			weights: weights.map((list) => [...list]),
			off: all[index]!.steps.map(
				(keys) => new Set(keys.flatMap((key, depth) => (objects[index]!.get(key) === false ? [depth] : []))),
			),
		}))
		for (const { self, rule } of rules)
			for (const effect of rule.effects) {
				if (effect.kind !== "shape") continue
				for (const { wearer, actor } of actorsAt(self, effect.target!)) {
					const shape = all[wearer]!.actors[actor]!.shapes.indexOf(effect.name)
					if (shape >= 0) changed[wearer]!.weights[actor]![shape] = effect.value
				}
			}
		const frames = changed.map(finished)
		spread(frames)
		return { frames, rules }
	}
}

export const restOf = (wearers: Wearer[]) => newReactor(wearers)(wearers.map(({ actors }) => poseOf(actors)))

export function dyed(actors: Actor[], rules: Rule[]) {
	const active = restOf([{ actors, rules }]).rules.flatMap(({ rule }) => rule.effects)
	const top = actors[0]?.path[0] ?? ""
	const isAt = (key: string, { own, path }: Target) =>
		own === null ? key === path || key === (path ? `${top}/${path}` : top) : key === own
	return (actor: Actor, slot: number, material: number): number => {
		const key = actorKey(actor)
		const steps = stepsOf(actor.path)
		let found = material
		for (const effect of active) {
			if (effect.kind === "material" && effect.slot === slot && effect.to !== null && isAt(key, effect.target!))
				found = effect.to
			if (effect.kind !== "swap" || effect.from !== material || effect.to === null) continue
			if (!effect.target || steps.some((step) => isAt(step, effect.target!))) found = effect.to
		}
		return found
	}
}

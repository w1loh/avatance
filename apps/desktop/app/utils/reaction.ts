import type { Effect, EffectTarget, Place, Reaction } from "../../shared/types"
import type { Actor } from "./clip"

export interface Spot {
	path: string[]
	off: number[]
}
export interface Target {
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

export const keyOf = (path: string[]) => path.join("/")
export const stepsOf = (path: string[]) => path.map((_, depth) => keyOf(path.slice(0, depth + 1)))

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

export function keysOf({ own, path }: Target, top: string): string[] {
	if (own !== null) return [own]
	return path ? [`${top}/${path}`, path] : [top]
}

export function dyed(top: string, rules: Rule[]) {
	const effects = rules.flatMap((rule) =>
		rule.effects.flatMap((effect) =>
			(effect.kind === "material" || effect.kind === "swap") && effect.to !== null
				? [{ ...effect, to: effect.to, keys: effect.target && new Set(keysOf(effect.target, top)) }]
				: [],
		),
	)
	return ({ path }: Actor, slot: number, material: number): number => {
		const key = keyOf(path)
		const steps = stepsOf(path)
		let found = material
		for (const effect of effects) {
			const isMeant =
				effect.kind === "material"
					? effect.slot === slot && effect.keys!.has(key)
					: effect.from === material && (!effect.keys || steps.some((step) => effect.keys!.has(step)))
			if (isMeant) found = effect.to
		}
		return found
	}
}

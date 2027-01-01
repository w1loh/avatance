import type { Effect, EffectTarget, Graft, Place, Reaction } from "../../../shared/types"
import { slopeOf } from "../../../shared/unity-clip"
import type { Known } from "../parameters"
import type { PrefabScene } from "../prefab-scene"
import { MAX_PARENTS, transformsOf } from "../transforms"
import type { Component, Kind } from "./components"
import { flagAt, itemsAt, numberAt, textAt, type Fields } from "./fields"
import { isChosen, menuItemOf, menuParameters, type MenuItem } from "./menus"

const AVATAR = "$$$AVATAR_ROOT$$$"
const PROXY_AVATAR = "$$AVATAR"
const DELETE = 0
const FULL = 100
const MAX_KEYS = 64
const MODES = { root: 1, rotation: 3, position: 4 }
const REACTIVE = new Set<Kind>(["shapes", "objects", "materials", "swaps"])
const SIDES = ["Left", "Right"]
const pairs = (...names: string[]) => names.flatMap((name) => SIDES.map((side) => side + name))
const fingers = (side: string) => Array.from({ length: 15 }, () => `${side}Hand`)
const BONES = [
	"Hips",
	pairs("UpperLeg", "LowerLeg", "Foot"),
	["Spine", "Chest", "Neck", "Head"],
	pairs("Shoulder", "UpperArm", "LowerArm", "Hand", "Foot"),
	["Head", "Head", "Head"],
	SIDES.map(fingers),
	"Chest",
].flat(2)

type Found = Place & { objects: bigint[] }

function newLocator({ frames, names, shown }: PrefabScene) {
	const transforms = transformsOf(frames)
	const known = new Map<bigint, Found>()
	const find = (start: bigint): Found => {
		const objects: bigint[] = []
		const seen = new Set<bigint>()
		let below: string | null = null
		for (let at = start; !seen.has(at) && seen.size < MAX_PARENTS;) {
			seen.add(at)
			const transform = transforms.get(at)
			if (transform === undefined) {
				below = String(at)
				break
			}
			objects.push(at)
			const { father } = frames.get(transform)!
			if (!father) break
			const above = frames.get(father)
			if (!above) {
				below = String(father)
				break
			}
			at = above.object
		}
		objects.reverse()
		return {
			objects,
			names: objects.map((id) => names.get(id) ?? ""),
			off: objects.flatMap((id, depth) => (shown.get(id) === false ? [depth] : [])),
			below,
		}
	}
	return (start: bigint): Found => {
		const found = known.get(start) ?? find(start)
		known.set(start, found)
		return found
	}
}

export interface Modular {
	reactions: Reaction<string>[]
	grafts: (Omit<Graft, "joint"> & { host: bigint })[]
	synced: ReturnType<typeof menuParameters>
}

export function readModular(scene: PrefabScene, known: Map<string, Known>): Modular {
	const locate = newLocator(scene)
	const found = scene.components.flatMap((component) => {
		if (scene.gone.get(component.id)) return []
		const { objects, ...place } = locate(component.host)
		return objects.some((id) => scene.gone.get(id)) ? [] : [{ component, objects, place }]
	})
	const menus = new Map(
		found.flatMap(({ component }) => (component.kind === "menu" ? [[component.host, component] as const] : [])),
	)
	const menuAbove = ({ component, objects }: (typeof found)[number]) =>
		[component.host, ...objects.toReversed()].flatMap((id) => menus.get(id) ?? [])[0]
	const reacting = new Set(
		found.filter(({ component }) => REACTIVE.has(component.kind)).flatMap((one) => menuAbove(one)?.id ?? []),
	)
	const items = new Map<bigint, MenuItem>()
	for (const menu of menus.values()) {
		const item = menuItemOf(menu, reacting.has(menu.id))
		if (item) items.set(menu.id, item)
	}
	const targetOf = (fields: Fields, path: string): EffectTarget | null => {
		const text = textAt(fields, `${path}.referencePath`)
		const id = fields.links.get(`${path}.targetObject`)?.id
		if (!text) return null
		const own = id ? locate(id) : null
		return {
			place: own && { names: own.names, off: own.off, below: own.below },
			path: text === AVATAR ? "" : text,
		}
	}
	return {
		reactions: found.flatMap((one): Reaction<string>[] => {
			const { component, place } = one
			const effects = effectsOf(component, targetOf)
			if (!effects.length) return []
			const item = items.get(menuAbove(one)?.id ?? 0n)
			const on = !item || isChosen(item, known)
			return [{ place, on, inverted: flagAt(component.fields, "m_inverted"), effects }]
		}),
		grafts: found.flatMap(({ component }) => graftOf(component) ?? []),
		synced: menuParameters([...items.values()], known),
	}
}

type Aim = (fields: Fields, path: string) => EffectTarget | null

const aimed = <T>(target: EffectTarget | null, effect: (target: EffectTarget) => T): T[] =>
	target ? [effect(target)] : []

function effectsOf({ kind, fields }: Component, targetOf: Aim): Effect<string>[] {
	if (kind === "shapes")
		return ["m_shapes", "Shapes"].flatMap((list) =>
			itemsAt(fields, list).flatMap((at) =>
				aimed(targetOf(fields, at("Object")), (target) => ({
					kind: "shape" as const,
					target,
					name: textAt(fields, at("ShapeName")),
					value: numberAt(fields, at("ChangeType")) === DELETE ? FULL : numberAt(fields, at("Value")),
				})),
			),
		)
	if (kind === "objects")
		return itemsAt(fields, "m_objects").flatMap((at) =>
			aimed(targetOf(fields, at("Object")), (target) => ({
				kind: "object" as const,
				target,
				active: flagAt(fields, at("Active")),
			})),
		)
	if (kind === "materials")
		return itemsAt(fields, "m_objects").flatMap((at) =>
			aimed(targetOf(fields, at("Object")), (target) => ({
				kind: "material" as const,
				target,
				slot: numberAt(fields, at("MaterialIndex")),
				to: fields.links.get(at("Material"))?.guid ?? null,
			})),
		)
	if (kind === "swaps")
		return itemsAt(fields, "m_swaps").map((at) => ({
			kind: "swap" as const,
			target: targetOf(fields, "m_root"),
			from: fields.links.get(at("From"))?.guid ?? null,
			to: fields.links.get(at("To"))?.guid ?? null,
		}))
	if (kind === "sync")
		return itemsAt(fields, "Bindings").flatMap((at) =>
			aimed(targetOf(fields, at("ReferenceMesh")), (target) => {
				const name = textAt(fields, at("Blendshape"))
				return {
					kind: "sync" as const,
					target,
					name,
					local: textAt(fields, at("LocalBlendshape")).trim() || name,
					curve: flagAt(fields, at("RemapCurveIsValid")) ? curveAt(fields, at("RemapCurve")) : null,
				}
			}),
		)
	return []
}

function curveAt(fields: Fields, path: string) {
	const keys = itemsAt(fields, `${path}.m_Curve`).slice(0, MAX_KEYS)
	const found = keys.flatMap((at) => {
		const [time, value] = [numberAt(fields, at("time")), numberAt(fields, at("value"))]
		return [time, value, slopeOf(textAt(fields, at("inSlope"))), slopeOf(textAt(fields, at("outSlope")))]
	})
	return found.length ? found : null
}

function graftOf({ kind, host, fields }: Component): Modular["grafts"][number] | null {
	const last = (path: string) => path.split("/").at(-1)!
	if (kind === "merge") {
		const to = textAt(fields, "mergeTarget.referencePath")
		if (!to) return null
		return {
			host,
			bone: last(to),
			merges: { prefix: textAt(fields, "prefix"), suffix: textAt(fields, "suffix") },
			snaps: null,
		}
	}
	if (kind !== "proxy") return null
	const below = textAt(fields, "subPath")
	const role = BONES[numberAt(fields, "boneReference")]
	if (below === PROXY_AVATAR || (!role && !below.trim())) return null
	const mode = numberAt(fields, "attachmentMode")
	return {
		host,
		bone: role ?? last(below),
		merges: null,
		snaps: {
			to: below.trim() ? last(below) : null,
			position: mode === MODES.root || mode === MODES.rotation,
			rotation: mode === MODES.root || mode === MODES.position,
		},
	}
}

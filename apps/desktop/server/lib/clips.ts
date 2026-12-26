import type { ClipCurve, ModelClip } from "../../shared/types"
import { scalar } from "./unity-yaml"

const MAX_KEYS = 2000
const SHAPE = "blendShape."
const RENDERERS = new Set(["23", "137"])

const slope = (text: string | undefined) => {
	const value = Number(text)
	return Number.isFinite(value) ? value : null
}

function keysOf(curve: string): (number | null)[] {
	const keys: (number | null)[] = []
	for (const [, time, value, before, after] of curve.matchAll(
		/^ +time: (\S+)\r?\n +value: (\S+)\r?\n +inSlope: (\S+)\r?\n +outSlope: (\S+)/gm,
	)) {
		if (keys.length >= MAX_KEYS * 4) break
		keys.push(Number(time) || 0, Number(value) || 0, slope(before), slope(after))
	}
	const constant = keys.every((key, i) => i % 4 !== 1 || key === keys[1])
	return constant ? keys.slice(0, 4) : keys
}

function targetOf(attribute: string, type: string): Pick<ClipCurve, "target" | "name"> | null {
	if (type === "1" && attribute === "m_IsActive") return { target: "object", name: "" }
	if (RENDERERS.has(type) && attribute === "m_Enabled") return { target: "renderer", name: "" }
	if (type === "137" && attribute.startsWith(SHAPE)) return { target: "shape", name: attribute.slice(SHAPE.length) }
	return null
}

export function parseClip(path: string, text: string): ModelClip | null {
	const section = text.match(/^ {2}m_FloatCurves:\r?\n([\s\S]*?)^ {2}m_PPtrCurves:/m)?.[1]
	if (!section) return null
	const curves = section.split(/^ {2}- (?=serializedVersion|curve)/m).flatMap((body): ClipCurve[] => {
		const [, attribute, where, type] =
			body.match(/^ {4}attribute: ([\s\S]*?)\r?\n {4}path:([\s\S]*?)\r?\n {4}classID: (\d+)/m) ?? []
		const found = targetOf(scalar(attribute ?? ""), type ?? "")
		const keys = found ? keysOf(body) : []
		return found && keys.length ? [{ ...found, path: scalar(where!), keys }] : []
	})
	if (!curves.length) return null
	return { path, length: Math.max(...curves.map(({ keys }) => keys.at(-4) ?? 0)), curves }
}

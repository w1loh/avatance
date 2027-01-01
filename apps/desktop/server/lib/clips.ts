import type { ClipCurve, ModelClip } from "../../shared/types"
import { floatCurves } from "../../shared/unity-clip"

const MAX_KEYS = 2000
const SHAPE = "blendShape."
const RENDERERS = new Set(["23", "137"])

function targetOf(attribute: string, type: string): Pick<ClipCurve, "target" | "name"> | null {
	if (type === "1" && attribute === "m_IsActive") return { target: "object", name: "" }
	if (RENDERERS.has(type) && attribute === "m_Enabled") return { target: "renderer", name: "" }
	if (type === "137" && attribute.startsWith(SHAPE)) return { target: "shape", name: attribute.slice(SHAPE.length) }
	return null
}

export function parseClip(path: string, text: string): ModelClip | null {
	const found = floatCurves(text, MAX_KEYS, (attribute, type) => !!targetOf(attribute, type))
	const curves = found.map(({ attribute, type, path: where, keys }): ClipCurve => ({
		...targetOf(attribute, type)!,
		path: where,
		keys,
	}))
	if (!curves.length) return null
	return { path, length: Math.max(...curves.map(({ keys }) => keys.at(-4) ?? 0)), curves }
}

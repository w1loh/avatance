import type { ClipCurve } from "./types"

export interface FloatCurve {
	attribute: string
	path: string
	type: string
	keys: ClipCurve["keys"]
}

export function scalar(text: string): string {
	const value = text
		.trim()
		.replace(/\\\r?\n\s*\\?/g, "")
		.replace(/\s*\r?\n\s*/g, " ")
	if (/^'.*'$/.test(value)) return value.slice(1, -1).replaceAll("''", "'")
	if (!/^".*"$/.test(value)) return value
	try {
		return JSON.parse(value.replace(/\\x([0-9a-f]{2})/gi, "\\u00$1"))
	} catch {
		return value.slice(1, -1)
	}
}

export const slopeOf = (text: string | undefined) => {
	const value = Number(text)
	return Number.isFinite(value) ? value : null
}

function keysOf(curve: string, limit: number): ClipCurve["keys"] {
	const keys: ClipCurve["keys"] = []
	for (const [, time, value, before, after] of curve.matchAll(
		/^ +time: (\S+)\r?\n +value: (\S+)\r?\n +inSlope: (\S+)\r?\n +outSlope: (\S+)/gm,
	)) {
		if (keys.length >= limit * 4) break
		keys.push(Number(time) || 0, Number(value) || 0, slopeOf(before), slopeOf(after))
	}
	const constant = keys.every((key, i) => i % 4 !== 1 || key === keys[1])
	return constant ? keys.slice(0, 4) : keys
}

export function floatCurves(
	text: string,
	limit: number,
	wanted: (attribute: string, type: string) => boolean,
): FloatCurve[] {
	const section = text.match(/^ {2}m_FloatCurves:\r?\n([\s\S]*?)^ {2}m_PPtrCurves:/m)?.[1] ?? ""
	return section.split(/^ {2}- (?=serializedVersion|curve)/m).flatMap((body): FloatCurve[] => {
		const [, name, where, type] =
			body.match(/^ {4}attribute: ([\s\S]{0,2000}?)\r?\n {4}path:([\s\S]{0,4000}?)\r?\n {4}classID: (\d+)/m) ?? []
		const attribute = scalar(name ?? "")
		if (!type || !wanted(attribute, type)) return []
		const keys = keysOf(body, limit)
		return keys.length ? [{ attribute, path: scalar(where!), type, keys }] : []
	})
}

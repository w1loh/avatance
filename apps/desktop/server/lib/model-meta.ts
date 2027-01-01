import { scalar } from "../../shared/unity-clip"
import { toId } from "../../shared/unity-yaml"

const NAMED = new Set(["1", "4", "23", "33", "43", "137"])

export interface ModelMeta {
	scale: number
	ids: Record<string, string>
	remap: Record<string, string>
}

export function parseModelMeta(meta: string): ModelMeta {
	const ids = new Map<string, string>()
	const name = (type: string, id: string, text: string) => {
		const key = `${type}:${scalar(text)}`
		if (NAMED.has(type) && !ids.has(key)) ids.set(key, String(toId(id)))
	}
	for (const [, type, id, text] of meta.matchAll(/- first:\s+(\d+): (-?\d+)\r?\n\s+second: (.*)/g))
		name(type!, id!, text!)
	const old = meta.match(/^ {2}fileIDToRecycleName:\r?\n((?: {4}.*\r?\n)*)/m)?.[1] ?? ""
	for (const [, id, text] of old.matchAll(/^ {4}(\d{6,8}): (.*)$/gm)) name(id!.slice(0, -5), id!, text!)
	const remap = [
		...meta.matchAll(
			/type: UnityEngine:Material\s+assembly: .*\r?\n\s+name: (.*)\r?\n\s+second: \{[^}]*guid: ([0-9a-f]{32})/g,
		),
	].map(([, text, guid]) => [scalar(text!), guid!])
	const scale = Number(meta.match(/^ +globalScale: ([\d.e-]+)/m)?.[1] ?? 1)
	return {
		scale: Number.isFinite(scale) && scale > 0 ? scale : 1,
		ids: Object.fromEntries(ids),
		remap: Object.fromEntries(remap),
	}
}

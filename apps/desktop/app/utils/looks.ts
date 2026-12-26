import type { LookMaterial } from "~~/shared/types"

export type Look = Omit<LookMaterial, "name">

const simplify = (name: string) =>
	name
		.toLowerCase()
		.replace(/\.\d+$/, "")
		.replace(/^(mt|tx|mat|m)_/, "")
		.replace(/[\s_-]+/g, "")

export function matchLooks(names: string[], looks: LookMaterial[]): Map<string, Look> {
	const keyed = looks.map((look) => ({ key: simplify(look.name), look }))
	const found = new Map<string, Look>()
	for (const name of names) {
		const key = simplify(name)
		if (!key) continue
		const exact = keyed.find((k) => k.key === key)
		const near = keyed
			.filter((k) => k.key.length > 1 && (k.key.includes(key) || key.includes(k.key)))
			.sort((a, b) => Math.abs(a.key.length - key.length) - Math.abs(b.key.length - key.length))[0]
		const look = (exact ?? near)?.look
		if (look) found.set(name, look)
	}
	return found
}

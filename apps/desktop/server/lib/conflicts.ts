import { compareVersions } from "@avatance/shared"
import type { NameConflict } from "../../shared/types"
import { isReserved } from "./inspect"
import type { Library } from "./library"
import { isLocalName } from "./library/names"
import { isYanked, vpmEntries } from "./listing"

const KEY = "nameConflicts"
type Known = Record<string, "notified" | "confirmed">
const idOf = (vpmName: string, key: string) => `${vpmName} ${key}`

const known = (lib: Library): Known => JSON.parse(lib.setting(KEY) ?? "{}")

export function nameConflicts(lib: Library): NameConflict[] {
	const own = new Map<string, { productId: string; name: string; version: string }>()
	for (const { manifest, productId, product } of vpmEntries(lib)) {
		const { name: vpmName, version } = manifest
		if (isYanked(manifest) || isLocalName(vpmName) || isReserved(vpmName)) continue
		const current = own.get(vpmName)
		if (!current || compareVersions(version, current.version) > 0)
			own.set(vpmName, { productId, name: product, version })
	}
	const confirmed = known(lib)
	return [...own].flatMap(([vpmName, item]) =>
		lib.holdersOf(vpmName).flatMap(({ key, name, version }) =>
			version === null
				? []
				: [
						{
							...item,
							vpmName,
							repository: { key, name, version },
							confirmed: confirmed[idOf(vpmName, key)] === "confirmed",
						},
					],
		),
	)
}

export function confirmConflict(lib: Library, vpmName: string, key: string): void {
	if (nameConflicts(lib).some((c) => c.vpmName === vpmName && c.repository.key === key)) {
		lib.setSetting(KEY, JSON.stringify({ ...known(lib), [idOf(vpmName, key)]: "confirmed" }))
	}
}

export function takeConflicts(lib: Library): NameConflict[] {
	const before = known(lib)
	const conflicts = nameConflicts(lib)
	const ids = new Set(conflicts.map((c) => idOf(c.vpmName, c.repository.key)))
	const after: Known = Object.fromEntries(
		Object.entries(before).filter(([id, state]) => state === "confirmed" || ids.has(id)),
	)
	for (const id of ids) after[id] ??= "notified"
	if (JSON.stringify(after) !== JSON.stringify(before)) lib.setSetting(KEY, JSON.stringify(after))
	return conflicts.filter((c) => !before[idOf(c.vpmName, c.repository.key)])
}

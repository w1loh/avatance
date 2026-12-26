import type { InstallCheck, PackageNeed, ProjectItem } from "../../../shared/types"
import type { Library } from "../library"
import type { ItemBuilder } from "./items"

export type ReleaseRef = { releaseId: string } | { packageId: string; version: string }

interface Context {
	lib: Library
	builder: ItemBuilder
	items: ProjectItem[]
	installed: Map<string, string>
}

export function precheck({ lib, builder, items, installed }: Context, refs: ReleaseRef[]): InstallCheck {
	const needs = new Map<string, PackageNeed>()
	const picked = new Map<string, string>()
	for (const ref of refs) {
		const own = "releaseId" in ref ? lib.packages.get(lib.releases.get(ref.releaseId).packageId) : null
		if (own) picked.set(own.id, own.productId)
		const [packageId, release] = "releaseId" in ref ? [own!.id, ref.releaseId] : [ref.packageId, ref.version]
		for (const need of builder.needs(packageId, release, installed)) needs.set(`${need.name} ${need.range}`, need)
	}
	const placed = items.filter((i) => i.place === "assets" && !i.migrated)
	const present = new Set(placed.map((i) => i.packageId))
	const switched = new Set([...picked].filter(([id]) => !present.has(id)).map(([, productId]) => productId))
	return {
		needs: [...needs.values()],
		variants: placed
			.filter((i) => switched.has(i.productId) && !picked.has(i.packageId))
			.map((i) => i.packageName || i.name),
	}
}

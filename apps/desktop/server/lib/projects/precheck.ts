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

function resolve(lib: Library, ref: ReleaseRef) {
	if (!("releaseId" in ref)) return { packageId: ref.packageId, release: ref.version, productId: null }
	const { id, productId } = lib.packages.get(lib.releases.get(ref.releaseId).packageId)
	return { packageId: id, release: ref.releaseId, productId }
}

export function precheck({ lib, builder, items, installed }: Context, refs: ReleaseRef[]): InstallCheck {
	const needs = new Map<string, PackageNeed>()
	const picked = refs.map((ref) => resolve(lib, ref))
	for (const { packageId, release } of picked)
		for (const need of builder.needs(packageId, release, installed)) needs.set(`${need.name} ${need.range}`, need)
	const placed = items.filter((i) => i.place === "assets" && !i.migrated)
	const present = new Set(placed.map((i) => i.packageId))
	const chosen = new Set(picked.map((p) => p.packageId))
	const switched = new Set(picked.filter((p) => !present.has(p.packageId)).map((p) => p.productId))
	return {
		needs: [...needs.values()],
		variants: placed
			.filter((i) => switched.has(i.productId) && !chosen.has(i.packageId))
			.map((i) => i.packageName || i.name),
	}
}

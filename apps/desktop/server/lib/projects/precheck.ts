import type { InstallCheck, PackageNeed, ProjectItem } from "../../../shared/types"
import type { Library } from "../library"
import { ProgressLog } from "../progress"
import type { ItemBuilder } from "./items"
import { programReport, type Entry } from "./programs"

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

const filesOf = (lib: Library, packageId: string, release: string): Entry[] =>
	lib
		.all(
			`SELECT f.hash, e.value entry FROM release_files f LEFT JOIN json_each(f.entries) e WHERE f.release_id = ?
      UNION SELECT j.value->>'sha256', NULL FROM index_releases r, json_each(r.files) j WHERE r.package_id = ? AND r.version = ?`,
			release,
			packageId,
			release,
		)
		.map(({ hash, entry }) => ({ hash, entry }))

export async function precheck(
	{ lib, builder, items, installed }: Context,
	refs: ReleaseRef[],
	entries: Entry[],
): Promise<InstallCheck> {
	const needs = new Map<string, PackageNeed>()
	const picked = refs.map((ref) => resolve(lib, ref))
	for (const { packageId, release } of picked)
		for (const need of builder.needs(packageId, release, installed)) needs.set(`${need.name} ${need.range}`, need)
	const placed = items.filter((i) => i.place === "assets" && !i.migrated)
	const present = new Set(placed.map((i) => i.packageId))
	const chosen = new Set(picked.map((p) => p.packageId))
	const switched = new Set(picked.filter((p) => !present.has(p.packageId)).map((p) => p.productId))
	const updates = [...chosen].every((id) => present.has(id))
	const before = (updates ? placed : [])
		.filter((i) => chosen.has(i.packageId))
		.flatMap((i) => i.releaseIds.flatMap((release) => filesOf(lib, i.packageId, release)))
	await lib.assetIndex.index(
		new ProgressLog(),
		[...new Set([...entries, ...before].map((e) => e.hash))].filter((hash) => lib.store.has(hash)),
	)
	return {
		needs: [...needs.values()],
		variants: placed
			.filter((i) => switched.has(i.productId) && !chosen.has(i.packageId))
			.map((i) => i.packageName || i.name),
		programs: programReport(lib, entries, before),
	}
}

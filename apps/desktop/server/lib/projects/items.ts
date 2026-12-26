import { compareVersions, type Placement, satisfies } from "@avatance/shared"
import { packageLabel, type PackageNeed, type ProjectItem, type Release } from "../../../shared/types"
import type { Library } from "../library"
import { AVAILABLE_INDEX, highest, latestRelease, releaseLabel } from "../library/rules"
import type { Scan } from "./judge"

export class ItemBuilder {
	constructor(private readonly lib: Library) {}

	packageRow(where: string, value: string) {
		return this.lib.one(
			`SELECT p.id, p.name, p.vpm_name, p.migrated_to, p.product_id, p.shared, d.name product FROM packages p JOIN products d ON d.id = p.product_id WHERE ${where} AND d.deleted_at IS NULL`,
			value,
		)
	}

	private indexedItem(packageId: string, versions: string[]) {
		const row = this.lib.one(
			"SELECT d.id, d.name FROM indexes i JOIN products d ON d.id = i.product_id WHERE i.package_id = ? AND d.deleted_at IS NULL",
			packageId,
		)
		if (!row) return null
		const releases = this.lib.all(
			`SELECT version, files FROM index_releases r WHERE package_id = ? AND ${AVAILABLE_INDEX}`,
			packageId,
		) as { version: string; files: string }[]
		const top = highest(releases)
		const packs = (files: string) =>
			(JSON.parse(files) as { sha256: string }[]).reduce((n, f) => {
				const file = this.lib.one("SELECT inspection FROM source_files WHERE hash = ?", f.sha256)
				return n + (file ? JSON.parse(file.inspection).unityPackages.length : 0)
			}, 0)
		return {
			productId: row.id as string,
			migrated: false,
			name: row.name as string,
			packageName: "",
			place: "assets" as const,
			versions,
			duplicate: false,
			newer: top && versions[0] && compareVersions(top.version, versions[0]) > 0 ? (top.version as string) : null,
			many: releases.some((r) => versions.includes(r.version) && packs(r.files) > 1),
		}
	}

	private latestIndexed(productId: string): { version: string; placement: Placement | null; alcom: boolean } | null {
		const top = highest(
			this.lib.all(
				`SELECT r.version, r.placement, r.alcom FROM index_releases r JOIN indexes i USING (package_id)
        WHERE i.product_id = ? AND ${AVAILABLE_INDEX}`,
				productId,
			) as { version: string; placement: Placement | null; alcom: number }[],
		)
		return top ? { version: top.version, placement: top.placement, alcom: !!top.alcom } : null
	}

	needs(packageId: string, releaseId: string | undefined, installed: Map<string, string>): PackageNeed[] {
		if (!releaseId) return []
		const own = this.packageRow("p.id = ?", packageId)
		const deps: Record<string, string> = own
			? this.lib.releases.get(releaseId).deps
			: (JSON.parse(
					this.lib.one(
						"SELECT manifest FROM index_releases WHERE package_id = ? AND version = ?",
						packageId,
						releaseId,
					)?.manifest ?? "{}",
				).vpmDependencies ?? {})
		const label = (name: string) =>
			this.lib.one(
				`SELECT d.name FROM indexes i JOIN products d ON d.id = i.product_id WHERE i.package_id = ?
        UNION ALL SELECT d.name FROM packages p JOIN products d ON d.id = p.product_id WHERE p.vpm_name = ?`,
				name,
				name,
			)?.name ?? name
		return Object.entries(deps)
			.filter(([name, range]) => !installed.has(name) || !satisfies(installed.get(name)!, range))
			.map(([name, range]) => ({ name, label: label(name), range, version: installed.get(name) ?? null }))
	}

	items(scan: Scan): ProjectItem[] {
		const leaf = (path: string) => path.slice(path.lastIndexOf("/") + 1).replace(/\.unitypackage$/i, "")
		const items: Omit<ProjectItem, "placement" | "needs">[] = []
		const newer = (releases: Release[], version: string) => {
			const top = latestRelease(releases)
			return top && compareVersions(top.version, version) > 0 ? releaseLabel(top) : null
		}
		for (const scanned of scan.items) {
			const item = { ...scanned, mixed: scanned.mixed ?? 0, size: scanned.size ?? 0 }
			const row = this.packageRow("p.id = ?", item.packageId)
			if (!row) {
				const indexed = this.indexedItem(item.packageId, item.releaseIds)
				if (indexed)
					items.push({
						...item,
						...indexed,
						entries: indexed.many
							? item.entries.map(leaf).sort((a, b) => a.localeCompare(b, "ja", { numeric: true }))
							: [],
					})
				continue
			}
			const { releases } = this.lib.packages.get(row.id)
			const matched = releases.filter((r) => item.releaseIds.includes(r.id))
			const many = matched.some(
				(r) =>
					r.files.reduce(
						(n, f) => n + (f.kind === "unity" ? (f.entries ?? f.inspection.unityPackages).length : 0),
						0,
					) > 1,
			)
			items.push({
				...item,
				productId: row.migrated_to ?? row.product_id,
				migrated: !!row.migrated_to,
				name: row.product,
				packageName: packageLabel(row.name),
				place: "assets",
				versions: matched.map(releaseLabel),
				newer: matched.length && !row.migrated_to ? newer(releases, matched[0]!.version) : null,
				entries: many ? item.entries.map(leaf).sort((a, b) => a.localeCompare(b, "ja", { numeric: true })) : [],
				duplicate: false,
			})
		}
		const indexedNewer = (version: string, latest: ReturnType<typeof this.latestIndexed>) =>
			latest?.alcom && compareVersions(latest.version, version) > 0 ? latest.version : null
		for (const { name, version } of scan.packages) {
			const indexed = this.lib.one(
				"SELECT d.id, d.name FROM indexes i JOIN products d ON d.id = i.product_id WHERE i.package_id = ? AND d.deleted_at IS NULL",
				name,
			)
			const own = this.packageRow("p.vpm_name = ?", name)
			const row = indexed && own?.migrated_to === indexed.id ? undefined : own
			if (!indexed && !row) continue
			const releases = row ? this.lib.packages.get(row.id).releases : []
			const release = releases.find((r) => r.version === version)
			const twin = items.find(
				(i) =>
					i.place === "assets" &&
					(i.packageId === row?.id || i.productId === (row?.migrated_to ?? indexed?.id)),
			)
			if (twin) twin.duplicate = true
			items.push({
				packageId: row?.id ?? name,
				productId: row?.migrated_to ?? row?.product_id ?? indexed!.id,
				migrated: !!row?.migrated_to,
				name: row?.product ?? indexed!.name,
				packageName: row ? packageLabel(row.name) : "",
				place: "packages",
				versions: [release ? releaseLabel(release) : version],
				releaseIds: [],
				newer: row?.migrated_to
					? null
					: row
						? newer(releases, version)
						: indexedNewer(version, this.latestIndexed(indexed!.id)),
				state: "installed",
				present: 0,
				total: 0,
				changed: 0,
				mixed: 0,
				mismatch: 0,
				size: 0,
				entries: [],
				folders: [],
				duplicate: !!twin,
				unowned: false,
			})
		}
		const installed = new Map(scan.packages.map((p) => [p.name, p.version]))
		return items
			.map((item) => ({
				...item,
				placement: this.latestIndexed(item.productId)?.placement ?? null,
				needs: item.place === "assets" ? this.needs(item.packageId, item.releaseIds[0], installed) : [],
			}))
			.sort((a, b) => a.name.localeCompare(b.name, "ja", { numeric: true }))
	}
}

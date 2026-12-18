import { compareVersions } from "@avatance/shared"
import type { AlcomOverview, IndexFile } from "../../shared/types"
import { publishedIndexes } from "./indexes/queries"
import { isReserved, type VpmManifest } from "./inspect"
import type { Library } from "./library"
import { manifestOf } from "./library/builder"
import { alcomName } from "./library/names"
import { MIGRATED, PUBLISHED_PACKAGE, PUBLISHED_RELEASE, TAKES_AVATARS } from "./library/rules"
import { Repositories } from "./repositories"

export interface ManualEntry {
	releaseId: string
	sha256: string
	manifest: VpmManifest
	productId: string
	product: string
	shop: string
	retired: boolean
}

export interface Entry {
	manifest: VpmManifest
	productId: string
	product: string
	shop: string
	source: { releaseId: string; sha256: string } | { manifest: VpmManifest; files: IndexFile[] }
}

const YANKED = { "vrc-get": { yanked: true } }

export const isYanked = (manifest: VpmManifest): boolean => !!manifest["vrc-get"]?.yanked

export function manualEntries(lib: Library): ManualEntry[] {
	const avatars = new Map<string, string[]>()
	for (const row of lib.all(
		`SELECT a.package_id, v.name FROM package_avatars a JOIN avatars v ON v.id = a.avatar_id JOIN packages p ON p.id = a.package_id
      JOIN products d ON d.id = p.product_id WHERE ${TAKES_AVATARS} ORDER BY v.name`,
	))
		avatars.set(row.package_id, [...(avatars.get(row.package_id) ?? []), row.name])
	const select = (where: string) =>
		lib
			.all(`SELECT r.id, r.label, r.version, r.deps, r.built_sha256, p.id package_id, p.name package, p.vpm_name, p.shared, p.migrated_to,
        d.id product_id, d.name product, d.shop,
        (SELECT f.inspection->'vpm' FROM release_files rf JOIN source_files f USING (hash) WHERE rf.release_id = r.id AND rf.hash = r.built_sha256) vpm
      FROM releases r JOIN packages p ON p.id = r.package_id JOIN products d ON d.id = p.product_id
      WHERE ${PUBLISHED_RELEASE} AND ${where}`)
			.map((row) => ({
				releaseId: row.id as string,
				sha256: row.built_sha256 as string,
				deps: JSON.parse(row.deps) as Record<string, string>,
				manifest: manifestOf({
					vpm: row.vpm ? JSON.parse(row.vpm) : null,
					vpmName: row.vpm_name,
					packageName: row.package,
					shared: !!row.shared,
					avatars: avatars.get(row.package_id) ?? [],
					product: row.product,
					shop: row.shop,
					label: row.label,
					version: row.version,
					deps: JSON.parse(row.deps),
				}),
				productId: row.product_id as string,
				product: row.product as string,
				shop: row.shop as string,
				retired: !!row.migrated_to,
				vpmName: row.vpm_name as string,
			}))
	const direct = select(PUBLISHED_PACKAGE).filter(({ manifest }) => !isReserved(manifest.name))
	const needed = new Set(direct.flatMap((r) => Object.keys(r.deps)))
	const shared = needed.size ? select("p.shared = 1").filter((r) => needed.has(r.vpmName)) : []
	return [...direct, ...shared].map(({ deps: _deps, vpmName: _name, ...entry }) => entry)
}

export function vpmEntries(lib: Library): Entry[] {
	return lib.memo("vpm", ["library", "indexes"], () => {
		const published = publishedIndexes(lib)
		const indexed = new Set(published.map((r) => `${r.vpmName} ${r.version}`))
		return [
			...manualEntries(lib)
				.filter((r) => !r.retired || !indexed.has(`${r.manifest.name} ${r.manifest.version}`))
				.map(({ releaseId, sha256, manifest, productId, product, shop, retired }) => ({
					manifest: { ...manifest, ...(retired && YANKED) },
					productId,
					product,
					shop,
					source: { releaseId, sha256 },
				})),
			...published.map(({ manifest, files, productId, product, shop, removed, replaces }) => ({
				manifest: {
					...manifest,
					displayName: alcomName(shop, manifest.displayName ?? manifest.name),
					...(replaces.length && { legacyPackages: replaces }),
					...(removed && YANKED),
				},
				productId,
				product,
				shop,
				source: { manifest, files },
			})),
		]
	})
}

export class VpmListing {
	readonly repositories: Repositories

	constructor(private readonly lib: Library) {
		this.repositories = new Repositories(lib)
	}

	entries(): Entry[] {
		return vpmEntries(this.lib)
	}

	find(vpmName: string, version: string): Entry | undefined {
		return this.entries().find((e) => e.manifest.name === vpmName && e.manifest.version === version)
	}

	index(origin: string, id?: string) {
		const own = id ? this.repositories.find(id) : null
		const moved = new Set(
			this.repositories
				.list()
				.filter((r) => r.registered)
				.map((r) => r.shop),
		)
		const packages: Record<string, { versions: Record<string, unknown> }> = {}
		for (const { manifest, source, shop } of this.entries()) {
			if (own ? !own.enabled || own.shop !== shop : moved.has(shop)) continue
			const entry = (packages[manifest.name] ??= { versions: {} })
			entry.versions[manifest.version] = {
				...manifest,
				url: `${origin}/vpm/${manifest.name}/${encodeURIComponent(manifest.version)}.zip`,
				...("sha256" in source ? { zipSHA256: source.sha256 } : {}),
			}
		}
		return own
			? {
					name: own.shop,
					id: `avatance.shop.${own.id}`,
					url: `${origin}/vpm/shops/${own.id}/index.json`,
					author: own.shop,
					packages,
				}
			: { name: "Avatance", id: "avatance.local", url: `${origin}/vpm/index.json`, author: "Avatance", packages }
	}

	overview(): AlcomOverview {
		const repositories = new Map(this.repositories.list().map((r) => [r.shop, r]))
		const latest = new Map<string, AlcomOverview["packages"][number]>()
		for (const { manifest, shop } of this.entries()) {
			if (isYanked(manifest)) continue
			const known = latest.get(manifest.name)
			if (known && compareVersions(known.version, manifest.version) >= 0) continue
			const repository = repositories.get(shop)
			latest.set(manifest.name, {
				id: manifest.name,
				displayName: manifest.displayName ?? manifest.name,
				version: manifest.version,
				source: repository?.enabled ? shop : "Avatance",
				pending: !!repository?.enabled && !repository.registered,
			})
		}
		const counts = new Map<string, number>(
			this.lib
				.all(
					`SELECT shop, COUNT(*) n FROM products d WHERE shop <> '' AND deleted_at IS NULL AND NOT (${MIGRATED}) GROUP BY shop`,
				)
				.map((row) => [row.shop as string, row.n as number]),
		)
		for (const { shop, enabled } of repositories.values()) if (enabled && !counts.has(shop)) counts.set(shop, 0)
		return {
			fetchedAt: this.repositories.mainFetchedAt(),
			shops: [...counts]
				.map(([shop, products]) => {
					const r = repositories.get(shop)
					return {
						shop,
						products,
						id: r?.id ?? null,
						enabled: !!r?.enabled,
						registered: !!r?.registered,
						fetchedAt: r?.fetchedAt ?? null,
					}
				})
				.sort((a, b) => b.products - a.products || a.shop.localeCompare(b.shop, "ja")),
			packages: [...latest.values()].sort((a, b) => a.displayName.localeCompare(b.displayName, "ja")),
		}
	}
}

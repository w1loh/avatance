import { compareVersions } from "@avatance/shared"
import type { IndexFile, IndexSource, ReleaseFile } from "../../../shared/types"
import { type Row, transaction } from "../db"
import { UserError } from "../errors"
import { isReserved, type VpmManifest } from "../inspect"
import type { Library } from "../library"
import { PUBLISHED_INDEX } from "../library/rules"
import { fingerprint } from "../signing"

export interface PublishedIndex {
	vpmName: string
	version: string
	manifest: VpmManifest
	files: IndexFile[]
	productId: string
	product: string
	shop: string
	removed: boolean
	replaces: string[]
}

function contents(lib: Library, files: IndexFile[]): ReleaseFile[] {
	return files.map(({ sha256 }) => {
		const { hash, name, size, inspection } = lib.files.get(sha256)
		return {
			hash,
			name,
			size,
			inspection,
			kind: inspection.unityPackages.length ? "unity" : "archive",
			entries: null,
		}
	})
}

function sources(lib: Library, rows: Row[], detailed: boolean): IndexSource[] {
	if (!rows.length) return []
	const ids = JSON.stringify(rows.map((r) => r.package_id))
	const releases = lib.all("SELECT * FROM index_releases WHERE package_id IN (SELECT value FROM json_each(?))", ids)
	const stored = new Set(
		lib
			.all(
				`SELECT f.hash FROM source_files f WHERE f.hash IN (SELECT j.value->>'sha256' FROM index_releases r, json_each(r.files) j
        WHERE r.package_id IN (SELECT value FROM json_each(?)))`,
				ids,
			)
			.map((r) => r.hash as string),
	)
	return rows.map((row) => ({
		packageId: row.package_id,
		productId: row.product_id,
		url: row.url,
		name: row.name,
		author: row.author,
		fingerprint: fingerprint(row.public_key),
		fetchedAt: row.fetched_at,
		error: row.error,
		releases: releases
			.filter((r) => r.package_id === row.package_id)
			.map((r) => {
				const files: IndexFile[] = JSON.parse(r.files)
				const ready = files.every((f) => stored.has(f.sha256))
				return {
					version: r.version,
					manifest: JSON.parse(r.manifest),
					files,
					blocked: r.blocked,
					removed: !!r.removed,
					ready,
					alcom: !!r.alcom,
					placement: r.placement,
					license: r.license ? JSON.parse(r.license) : null,
					contents: detailed && ready ? contents(lib, files) : [],
				}
			})
			.sort((a, b) => Number(a.removed) - Number(b.removed) || compareVersions(b.version, a.version)),
	}))
}

export const listIndexes = (lib: Library): IndexSource[] =>
	sources(lib, lib.all("SELECT * FROM indexes ORDER BY name"), false)

export const indexOf = (lib: Library, productId: string): IndexSource | null =>
	sources(lib, lib.all("SELECT * FROM indexes WHERE product_id = ?", productId), true)[0] ?? null

export function publishedIndexes(lib: Library): PublishedIndex[] {
	const replaced = lib.all("SELECT migrated_to, vpm_name FROM packages WHERE migrated_to IS NOT NULL")
	return lib
		.all(`SELECT r.*, d.id product_id, d.name product, d.shop FROM index_releases r JOIN indexes i USING (package_id) JOIN products d ON d.id = i.product_id
      WHERE ${PUBLISHED_INDEX}`)
		.filter((row) => !isReserved(row.package_id))
		.map((row) => ({
			vpmName: row.package_id,
			version: row.version,
			manifest: JSON.parse(row.manifest),
			files: JSON.parse(row.files),
			productId: row.product_id,
			product: row.product,
			shop: row.shop,
			removed: !!row.removed,
			replaces: replaced
				.filter((p) => p.migrated_to === row.product_id && p.vpm_name !== row.package_id)
				.map((p) => p.vpm_name as string),
		}))
}

export function indexRelease(lib: Library, packageId: string, version: string): { name: string; files: IndexFile[] } {
	const row = lib.one(
		`SELECT r.files, d.name FROM index_releases r JOIN indexes i USING (package_id) JOIN products d ON d.id = i.product_id
      WHERE r.package_id = ? AND r.version = ? AND r.blocked IS NULL`,
		packageId,
		version,
	)
	if (!row) throw new UserError("取得可能なバージョンが見つかりません。", 404)
	return { name: row.name, files: JSON.parse(row.files) }
}

export function takeUpdates(lib: Library): { productId: string; name: string; version: string }[] {
	return transaction(lib.db, () => {
		const rows =
			lib.all(`SELECT r.version, i.product_id, d.name FROM index_releases r JOIN indexes i USING (package_id) JOIN products d ON d.id = i.product_id
        WHERE r.notified = 0 AND r.removed = 0 AND r.blocked IS NULL AND d.deleted_at IS NULL AND d.hidden = 0`)
		lib.run("UPDATE index_releases SET notified = 1 WHERE notified = 0")
		return rows.map((r) => ({ productId: r.product_id, name: r.name, version: r.version }))
	})
}

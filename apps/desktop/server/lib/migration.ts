import { type MigrationSource, packageLabel } from "../../shared/types"
import { transaction } from "./db"
import { UserError } from "./errors"
import type { Library } from "./library"
import { inherit } from "./library/merge"

interface Clue {
	packageId: string
	hashes: Iterable<string>
	itemId: string | null
}

const ORDER = ["id", "file", "item", null] as const

export function sources(lib: Library, { packageId, hashes, itemId }: Clue): MigrationSource[] {
	const matched = new Set(
		lib
			.all(
				`SELECT DISTINCT r.package_id FROM release_files f JOIN releases r ON r.id = f.release_id
    WHERE f.kind = 'unity' AND f.hash IN (SELECT value FROM json_each(?))`,
				JSON.stringify([...hashes]),
			)
			.map((row) => row.package_id as string),
	)
	return lib
		.all(
			`SELECT p.id, p.name, p.vpm_name, d.name product, d.shop, d.booth_item_id FROM packages p JOIN products d ON d.id = p.product_id
    WHERE d.kind = 'manual' AND p.shared = 0 AND p.migrated_to IS NULL AND (d.deleted_at IS NULL AND d.ignored = 0 OR p.vpm_name = ?) ORDER BY d.name, p.created_at`,
			packageId,
		)
		.map((row) => ({
			packageId: row.id,
			name: row.product,
			packageName: packageLabel(row.name),
			shop: row.shop,
			reason:
				row.vpm_name === packageId
					? ("id" as const)
					: matched.has(row.id)
						? ("file" as const)
						: itemId && row.booth_item_id === itemId
							? ("item" as const)
							: null,
		}))
		.sort((a, b) => ORDER.indexOf(a.reason) - ORDER.indexOf(b.reason))
}

export function migrate(lib: Library, sourceId: string, productId: string): void {
	const source = lib.packages.get(sourceId)
	if (source.shared || source.migratedTo || lib.products.get(source.productId).kind !== "manual")
		throw new UserError("このパッケージの移行は不可能です。", 409)
	inherit(lib, source, productId)
	lib.run("UPDATE packages SET migrated_to = ? WHERE id = ?", productId, sourceId)
}

export function sourceOf(lib: Library, productId: string): (MigrationSource & { vpmName: string }) | null {
	const row = lib.one(
		"SELECT p.id, p.name, p.vpm_name, d.name product, d.shop FROM packages p JOIN products d ON d.id = p.product_id WHERE p.migrated_to = ?",
		productId,
	)
	return row
		? {
				packageId: row.id,
				name: row.product,
				packageName: packageLabel(row.name),
				shop: row.shop,
				vpmName: row.vpm_name,
				reason: null,
			}
		: null
}

export function separate(lib: Library, productId: string): void {
	if (
		lib.one(
			"SELECT 1 FROM packages p JOIN indexes i ON i.product_id = p.migrated_to WHERE p.migrated_to = ? AND p.vpm_name = i.package_id",
			productId,
		)
	) {
		throw new UserError("パッケージ ID が同一のため、移行の解除は不可能です。", 409)
	}
	lib.run("UPDATE packages SET migrated_to = NULL WHERE migrated_to = ?", productId)
}

export function sourcesOf(lib: Library, productId: string): MigrationSource[] {
	const index = lib.one("SELECT package_id FROM indexes WHERE product_id = ?", productId)
	if (!index) return []
	const hashes = lib
		.all(
			"SELECT DISTINCT j.value->>'sha256' hash FROM index_releases r, json_each(r.files) j WHERE r.package_id = ?",
			index.package_id,
		)
		.map((row) => row.hash as string)
	return sources(lib, { packageId: index.package_id, hashes, itemId: null })
}

export function replaceSource(lib: Library, productId: string, sourceId: string | null): void {
	if (!lib.one("SELECT 1 FROM indexes WHERE product_id = ?", productId))
		throw new UserError("配布インデックスの商品のみ、移行先に指定可能です。", 409)
	transaction(lib.db, () => {
		separate(lib, productId)
		if (sourceId) migrate(lib, sourceId, productId)
	})
}

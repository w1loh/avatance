import type { License } from "@avatance/shared"
import type { Library } from "."
import { inspectFile } from "../inspect"
import { AVAILABLE_INDEX } from "./rules"

let filling: Promise<void> | null = null

export function fillLicenses(lib: Library): Promise<void> {
	filling ??= fill(lib).finally(() => (filling = null))
	return filling
}

async function fill(lib: Library): Promise<void> {
	for (const { hash, name } of lib.all(
		"SELECT hash, name FROM source_files WHERE json_type(inspection, '$.license') IS NULL",
	)) {
		const { license } = await inspectFile(lib.store.blobPath(hash), name, hash)
		lib.run(
			"UPDATE source_files SET inspection = json_set(inspection, '$.license', json(?)) WHERE hash = ?",
			JSON.stringify(license),
			hash,
		)
	}
}

export interface ReleaseLicense {
	productId: string
	source: string
	releaseId: string | null
	version: string
	license: License | null
}

export function releaseLicenses(lib: Library, productIds?: string[]): ReleaseLicense[] {
	const FROM_FILES = `SELECT f.inspection->'$.license' FROM source_files f WHERE json_type(f.inspection, '$.license') = 'object' AND f.hash IN`
	const only = (column: string) => (productIds ? `AND ${column} IN (SELECT value FROM json_each(?))` : "")
	const params = productIds ? [JSON.stringify(productIds), JSON.stringify(productIds)] : []
	type Found = {
		product_id: string
		source: string
		release_id: string | null
		version: string
		license: string | null
	}
	const rows = lib.all(
		`SELECT p.product_id, p.id source, r.id release_id, r.version, (${FROM_FILES} (SELECT hash FROM release_files WHERE release_id = r.id) LIMIT 1) license
      FROM releases r JOIN packages p ON p.id = r.package_id WHERE r.state = 'finalized' AND r.deleted_at IS NULL AND p.migrated_to IS NULL ${only("p.product_id")}
    UNION ALL SELECT i.product_id, r.package_id, NULL, r.version, COALESCE(r.license, (${FROM_FILES} (SELECT j.value->>'sha256' FROM json_each(r.files) j) LIMIT 1))
      FROM index_releases r JOIN indexes i USING (package_id) WHERE ${AVAILABLE_INDEX} ${only("i.product_id")}`,
		...params,
	) as Found[]
	return rows.map((row) => ({
		productId: row.product_id,
		source: row.source,
		releaseId: row.release_id,
		version: row.version,
		license: row.license ? (JSON.parse(row.license) as License) : null,
	}))
}

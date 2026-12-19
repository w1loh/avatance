import { License } from "@avatance/shared"
import type { Library } from "."
import type { ProductLicense } from "../../../shared/types"
import { licenseOfFile } from "../license"

const FROM_FILES = `SELECT f.inspection->'$.license' license FROM source_files f
  WHERE json_type(f.inspection, '$.license') = 'object' AND f.hash IN (
    SELECT rf.hash FROM release_files rf JOIN releases r ON r.id = rf.release_id JOIN packages p ON p.id = r.package_id
      WHERE p.product_id = ?1 AND r.deleted_at IS NULL
    UNION SELECT j.value->>'sha256' FROM index_releases ir JOIN indexes i USING (package_id), json_each(ir.files) j
      WHERE i.product_id = ?1 AND ir.removed = 0)
  ORDER BY f.created_at DESC LIMIT 1`

export function productLicense(lib: Library, productId: string): ProductLicense | null {
	const declared = lib.one("SELECT license FROM indexes WHERE product_id = ? AND license IS NOT NULL", productId)
	const row = declared ?? lib.one(FROM_FILES, productId)
	const parsed = row && License.safeParse(JSON.parse(row.license))
	if (!parsed?.success) return null
	const license = parsed.data
	const file = license.document && lib.one("SELECT name FROM source_files WHERE hash = ?", license.document.sha256)
	return { ...license, source: declared ? "seller" : "file", fileName: file?.name ?? null }
}

export async function fillLicenses(lib: Library): Promise<void> {
	for (const { hash } of lib.all("SELECT hash FROM source_files WHERE json_type(inspection, '$.license') IS NULL")) {
		const license = await licenseOfFile(lib.store.blobPath(hash), hash).catch(() => null)
		lib.run(
			"UPDATE source_files SET inspection = json_set(inspection, '$.license', json(?)) WHERE hash = ?",
			JSON.stringify(license),
			hash,
		)
	}
}

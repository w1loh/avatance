import type { Library } from "."
import { licenseOfFile } from "../license"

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

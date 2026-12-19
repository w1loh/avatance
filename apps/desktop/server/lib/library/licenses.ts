import type { Library } from "."
import { inspectFile } from "../inspect"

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

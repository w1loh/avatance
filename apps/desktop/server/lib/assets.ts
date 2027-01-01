import { createReadStream } from "node:fs"
import { ZipReader } from "./archive"
import { transaction } from "./db"
import { UserError } from "./errors"
import type { Library } from "./library"
import type { Program } from "./programs"
import type { ProgressLog } from "./progress"
import type { Asset } from "./projects/judge"
import { indexAssets } from "./unitypackage"

export class AssetIndex {
	private queue: Promise<unknown> = Promise.resolve()

	constructor(private readonly lib: Library) {}

	index(progress: ProgressLog, hashes?: string[]): Promise<void> {
		const turn = this.queue.then(() => this.run(progress, hashes))
		this.queue = turn.catch(() => {})
		return turn
	}

	private async run(progress: ProgressLog, hashes?: string[]): Promise<void> {
		const files = hashes
			? hashes.flatMap((hash) =>
					this.lib.all(
						"SELECT hash, name, size, inspection FROM source_files WHERE hash = ? AND indexed = 0",
						hash,
					),
				)
			: this.lib.all(`SELECT f.hash, f.name, f.size, f.inspection FROM source_files f WHERE f.indexed = 0
      AND EXISTS (SELECT 1 FROM release_files rf JOIN releases r ON r.id = rf.release_id WHERE rf.hash = f.hash AND rf.kind = 'unity' AND r.state = 'finalized')
      OR f.indexed = 0 AND f.hash IN (SELECT j.value->>'sha256' FROM index_releases r, json_each(r.files) j)`)
		progress.stage(
			"登録済みの素材の一覧を作成",
			0,
			files.length ? 50 : 0,
			files.reduce((n, f) => n + f.size, 0),
		)
		for (const { hash, name, inspection } of files) {
			progress.log(name)
			const rows: (Asset & { path: string; program: Program | null })[] = []
			const path = this.lib.store.blobPath(hash)
			const read = (size: number) => progress.advance(size)
			try {
				const { type, unityPackages } = JSON.parse(inspection)
				if (type === "unitypackage")
					rows.push(...(await indexAssets(createReadStream(path), read)).map((a) => ({ ...a, entry: "" })))
				else if (unityPackages.length) {
					await ZipReader.use(path, async (zip) => {
						for (const { path: entry } of unityPackages)
							rows.push(
								...(await indexAssets(await zip.stream(zip.find(entry)), read)).map((a) => ({
									...a,
									entry,
								})),
							)
					})
				}
			} catch (error) {
				if (!(error instanceof UserError)) throw error
				progress.log(error.message)
			}
			transaction(this.lib.db, () => {
				for (const row of rows) {
					this.lib.run(
						"INSERT OR REPLACE INTO asset_index (hash, entry, guid, path, size, sha256) VALUES (?, ?, ?, ?, ?, ?)",
						hash,
						row.entry,
						row.guid,
						row.path,
						row.size,
						row.sha256,
					)
					if (row.program)
						this.lib.run(
							"INSERT OR REPLACE INTO programs (sha256, auto, powers) VALUES (?, ?, ?)",
							row.sha256,
							JSON.stringify(row.program.auto),
							JSON.stringify(row.program.powers),
						)
				}
				this.lib.run("UPDATE source_files SET indexed = 1 WHERE hash = ?", hash)
			})
		}
	}
}

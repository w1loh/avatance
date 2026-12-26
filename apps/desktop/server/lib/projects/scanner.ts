import { existsSync } from "node:fs"
import { stat } from "node:fs/promises"
import { join } from "node:path"
import { transaction } from "../db"
import { UserError } from "../errors"
import { Filter } from "../fingerprint"
import type { Library } from "../library"
import { each } from "../pool"
import type { ProgressLog } from "../progress"
import { hashFile } from "../store"
import { now } from "../time"
import { readGuid, READERS, readPackages, walkAssets } from "./files"
import { type Asset, type Candidate, type Extra, type Found, group, judge, type Scan } from "./judge"

const PLACED = "Avatance"
const HASHERS = 4

export class Scanner {
	constructor(private readonly lib: Library) {}

	private candidates(): Candidate[] {
		const assets = group(
			this.lib.all("SELECT hash, entry, guid, path, size, sha256 FROM asset_index") as (Asset & {
				hash: string
			})[],
			(a) => a.hash,
		)
		const indexed = this.lib
			.all(`SELECT r.package_id, r.version, i.product_id, r.files, r.fingerprint FROM index_releases r JOIN indexes i USING (package_id) JOIN products d ON d.id = i.product_id
      WHERE r.blocked IS NULL AND d.deleted_at IS NULL`)
			.map((row) => ({
				productId: row.product_id as string,
				packageId: row.package_id as string,
				releaseId: row.version as string,
				hashes: (JSON.parse(row.files) as { sha256: string }[]).map((f) => f.sha256),
				print: row.fingerprint ? JSON.parse(row.fingerprint) : null,
			}))
		const moved = new Set(indexed.flatMap((r) => r.hashes.map((hash) => `${r.productId} ${hash}`)))
		const manual = [
			...group(
				this.lib
					.all(`SELECT r.id, r.package_id, p.product_id, p.migrated_to, rf.hash, rf.entries FROM release_files rf JOIN releases r ON r.id = rf.release_id
      JOIN packages p ON p.id = r.package_id JOIN products d ON d.id = p.product_id
      WHERE rf.kind = 'unity' AND r.state = 'finalized' AND r.deleted_at IS NULL AND d.deleted_at IS NULL`),
				(r) => r.id as string,
			),
		]
			.filter(([, files]) => !files.some((f) => moved.has(`${f.migrated_to} ${f.hash}`)))
			.map(([releaseId, files]) => ({
				releaseId,
				packageId: files[0]!.package_id,
				productId: files[0]!.product_id,
				assets: files.flatMap(({ hash, entries }) => {
					const chosen: string[] | null = entries ? JSON.parse(entries) : null
					return (assets.get(hash) ?? []).filter((a) => !chosen || chosen.includes(a.entry))
				}),
			}))
		return [
			...manual,
			...indexed.map(({ releaseId, packageId, productId, hashes, print }) => {
				const found = hashes.flatMap((hash) => assets.get(hash) ?? [])
				return found.length || !print
					? { releaseId, packageId, productId, assets: found }
					: { releaseId, packageId, productId, assets: [], filter: new Filter(packageId, print) }
			}),
		]
	}

	async scan(place: { id: string; path: string }, progress: ProgressLog): Promise<void> {
		const root = join(place.path, "Assets")
		if (!existsSync(root)) throw new UserError("プロジェクトの Assets フォルダが見つかりません。", 404)
		await this.lib.assetIndex.index(progress)
		const candidates = this.candidates()
		const sizes = new Map(
			[
				...group(
					candidates.flatMap((c) => c.assets),
					(a) => a.guid,
				),
			].map(([guid, list]) => [guid, new Set(list.map((a) => a.size))]),
		)
		const filtered = new Set(candidates.filter((c) => c.filter).map((c) => c.packageId))
		const loose = new Set(
			candidates.filter((c) => filtered.has(c.packageId)).flatMap((c) => c.assets.map((a) => a.guid)),
		)

		progress.stage("Assets の内容を確認", 50, 70, 1)
		const all = await walkAssets(root)
		const metas = all.filter((p) => p.endsWith(".meta"))
		progress.stage("素材の識別番号を照合", 50, 70, metas.length)
		const hits: { guid: string; path: string }[] = []
		await each(metas, READERS, async (path) => {
			const guid = await readGuid(join(root, path))
			if (guid && sizes.has(guid)) hits.push({ guid, path: path.slice(0, -5) })
			progress.advance(1)
		})

		const known = new Map(
			this.lib
				.all("SELECT path, size, mtime, sha256 FROM project_files WHERE project_id = ?", place.id)
				.map((r) => [r.path as string, r]),
		)
		const found: Found[] = []
		const extras: Extra[] = []
		const files: { path: string; size: number; mtime: number; sha256: string }[] = []
		const stats = new Map<string, { size: number; mtime: number }>()
		const tops = new Set(hits.filter((h) => loose.has(h.guid)).map((h) => h.path.split("/")[0]!))
		const named = new Set(hits.map((h) => h.path))
		const strays = all.filter(
			(p) => !p.endsWith(".meta") && p.includes("/") && tops.has(p.split("/")[0]!) && !named.has(p),
		)
		await each([...hits.map((h) => h.path), ...strays], READERS, async (path) => {
			const info = await stat(join(root, path)).catch(() => null)
			if (info?.isFile()) stats.set(path, { size: info.size, mtime: Math.floor(info.mtimeMs) })
		})
		const digest = async (path: string) => {
			const { size, mtime } = stats.get(path)!
			const old = known.get(path)
			const sha256 =
				old && old.size === size && old.mtime === mtime
					? (old.sha256 as string)
					: await hashFile(join(root, path)).catch(() => null)
			if (sha256) files.push({ path, size, mtime, sha256 })
			return sha256
		}
		progress.stage(
			"内容を比較",
			70,
			100,
			[...stats.values()].reduce((n, s) => n + s.size, 0),
		)
		await each(
			hits.filter((h) => stats.has(h.path)),
			HASHERS,
			async ({ guid, path }) => {
				const { size } = stats.get(path)!
				const sha256 = sizes.get(guid)!.has(size) || loose.has(guid) ? await digest(path) : null
				progress.advance(size)
				found.push({ guid, path, size, sha256 })
			},
		)
		await each(
			strays.filter((p) => stats.has(p)),
			HASHERS,
			async (path) => {
				const sha256 = await digest(path)
				progress.advance(stats.get(path)!.size)
				if (sha256) extras.push({ path, size: stats.get(path)!.size, sha256 })
			},
		)

		const { items, files: placed, shared } = judge(candidates, found, extras)
		const matched = new Set(found.map((f) => f.path.split("/")[0]))
		const count = (list: string[]) =>
			[...group(list, (name) => name)]
				.map(([name, { length }]) => ({ name, files: length }))
				.sort((a, b) => a.name.localeCompare(b.name, "ja", { numeric: true }))
		const contents = all.filter((p) => !p.endsWith(".meta") && p.includes("/"))
		const scan: Scan = {
			items,
			shared,
			packages: await readPackages(place.path),
			unknown: count(
				contents.map((p) => p.split("/")[0]!).filter((name) => name !== PLACED && !matched.has(name)),
			),
			placed: count(
				contents
					.map((p) => p.split("/"))
					.filter(([top, name]) => top === PLACED && name)
					.map(([, name]) => name!),
			).map(({ name, files }) => ({ folder: name, files })),
		}
		transaction(this.lib.db, () => {
			this.lib.run(
				`INSERT INTO projects (id, path, scan, scanned_at) VALUES (?, ?, ?, ?)
        ON CONFLICT(id) DO UPDATE SET path = excluded.path, scan = excluded.scan, scanned_at = excluded.scanned_at`,
				place.id,
				place.path,
				JSON.stringify(scan),
				now(),
			)
			this.lib.run("DELETE FROM project_items WHERE project_id = ?", place.id)
			for (const item of scan.items)
				this.lib.run(
					"INSERT INTO project_items (project_id, package_id, place) VALUES (?, ?, 'assets')",
					place.id,
					item.packageId,
				)
			for (const pkg of scan.packages)
				this.lib.run(
					"INSERT INTO project_items (project_id, package_id, place) VALUES (?, ?, 'packages')",
					place.id,
					pkg.name,
				)
			this.lib.run("DELETE FROM project_files WHERE project_id = ?", place.id)
			this.lib.run("DELETE FROM project_assets WHERE project_id = ?", place.id)
			for (const [packageId, list] of placed)
				for (const f of list)
					this.lib.run(
						"INSERT OR REPLACE INTO project_assets (project_id, package_id, path, guid, size, state) VALUES (?, ?, ?, ?, ?, ?)",
						place.id,
						packageId,
						f.path,
						f.guid,
						f.size,
						f.state,
					)
			for (const f of files)
				this.lib.run(
					"INSERT OR REPLACE INTO project_files (project_id, path, size, mtime, sha256) VALUES (?, ?, ?, ?, ?)",
					place.id,
					f.path,
					f.size,
					f.mtime,
					f.sha256,
				)
		})
	}
}

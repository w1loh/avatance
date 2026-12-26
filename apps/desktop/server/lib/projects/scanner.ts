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
import { type Asset, type Candidate, type Extra, type Found, group, type ItemFile, judge, type Scan } from "./judge"

const PLACED = "Avatance"
const HASHERS = 4

interface Place {
	id: string
	path: string
}
interface Measured extends Extra {
	mtime: number
}
interface Targets {
	hits: { guid: string; path: string }[]
	strays: string[]
	sizes: Map<string, Set<number>>
	loose: Set<string>
}

const topOf = (path: string) => path.split("/")[0]!

async function locate(root: string, all: string[], candidates: Candidate[], progress: ProgressLog): Promise<Targets> {
	const byGuid = group(
		candidates.flatMap((c) => c.assets),
		(a) => a.guid,
	)
	const sizes = new Map([...byGuid].map(([guid, list]) => [guid, new Set(list.map((a) => a.size))]))
	const filtered = new Set(candidates.filter((c) => c.filter).map((c) => c.packageId))
	const loose = new Set(
		candidates.filter((c) => filtered.has(c.packageId)).flatMap((c) => c.assets.map((a) => a.guid)),
	)
	const metas = all.filter((p) => p.endsWith(".meta"))
	progress.stage("素材の識別番号を照合", 50, 70, metas.length)
	const hits: Targets["hits"] = []
	await each(metas, READERS, async (path) => {
		const guid = await readGuid(join(root, path))
		if (guid && sizes.has(guid)) hits.push({ guid, path: path.slice(0, -5) })
		progress.advance(1)
	})
	const tops = new Set(hits.filter((h) => loose.has(h.guid)).map((h) => topOf(h.path)))
	const named = new Set(hits.map((h) => h.path))
	const strays = all.filter((p) => !p.endsWith(".meta") && p.includes("/") && tops.has(topOf(p)) && !named.has(p))
	return { hits, strays, sizes, loose }
}

function summarize(all: string[], found: Found[]): Pick<Scan, "unknown" | "placed"> {
	const matched = new Set(found.map((f) => topOf(f.path)))
	const contents = all.filter((p) => !p.endsWith(".meta") && p.includes("/"))
	const count = (list: string[]) =>
		[...group(list, (name) => name)]
			.map(([name, { length }]) => ({ name, files: length }))
			.sort((a, b) => a.name.localeCompare(b.name, "ja", { numeric: true }))
	return {
		unknown: count(contents.map(topOf).filter((name) => name !== PLACED && !matched.has(name))),
		placed: count(
			contents
				.map((p) => p.split("/"))
				.filter(([top, name]) => top === PLACED && name)
				.map(([, name]) => name!),
		).map(({ name, files }) => ({ folder: name, files })),
	}
}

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

	private async digests(place: Place, root: string, paths: string[]) {
		const known = new Map(
			this.lib
				.all("SELECT path, size, mtime, sha256 FROM project_files WHERE project_id = ?", place.id)
				.map((r) => [r.path as string, r]),
		)
		const stats = new Map<string, { size: number; mtime: number }>()
		await each(paths, READERS, async (path) => {
			const info = await stat(join(root, path)).catch(() => null)
			if (info?.isFile()) stats.set(path, { size: info.size, mtime: Math.floor(info.mtimeMs) })
		})
		const files: Measured[] = []
		const digest = async (path: string): Promise<string | null> => {
			const { size, mtime } = stats.get(path)!
			const old = known.get(path)
			const sha256 =
				old && old.size === size && old.mtime === mtime
					? (old.sha256 as string)
					: await hashFile(join(root, path)).catch(() => null)
			if (sha256) files.push({ path, size, mtime, sha256 })
			return sha256
		}
		return { stats, files, digest }
	}

	private async compare(
		place: Place,
		root: string,
		{ hits, strays, sizes, loose }: Targets,
		progress: ProgressLog,
	): Promise<{ found: Found[]; extras: Extra[]; files: Measured[] }> {
		const { stats, files, digest } = await this.digests(place, root, [...hits.map((h) => h.path), ...strays])
		const found: Found[] = []
		const extras: Extra[] = []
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
				const { size } = stats.get(path)!
				const sha256 = await digest(path)
				progress.advance(size)
				if (sha256) extras.push({ path, size, sha256 })
			},
		)
		return { found, extras, files }
	}

	private store(place: Place, scan: Scan, placed: Map<string, ItemFile[]>, files: Measured[]): void {
		transaction(this.lib.db, () => {
			this.lib.run(
				`INSERT INTO projects (id, path, scan, scanned_at) VALUES (?, ?, ?, ?)
        ON CONFLICT(id) DO UPDATE SET path = excluded.path, scan = excluded.scan, scanned_at = excluded.scanned_at`,
				place.id,
				place.path,
				JSON.stringify(scan),
				now(),
			)
			for (const table of ["project_items", "project_files", "project_assets"])
				this.lib.run(`DELETE FROM ${table} WHERE project_id = ?`, place.id)
			const addItem = (id: string, kind: "assets" | "packages") =>
				this.lib.run(
					"INSERT INTO project_items (project_id, package_id, place) VALUES (?, ?, ?)",
					place.id,
					id,
					kind,
				)
			for (const item of scan.items) addItem(item.packageId, "assets")
			for (const pkg of scan.packages) addItem(pkg.name, "packages")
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

	async scan(place: Place, progress: ProgressLog): Promise<void> {
		const root = join(place.path, "Assets")
		if (!existsSync(root)) throw new UserError("プロジェクトの Assets フォルダが見つかりません。", 404)
		await this.lib.assetIndex.index(progress)
		const candidates = this.candidates()
		progress.stage("Assets の内容を確認", 50, 70, 1)
		const all = await walkAssets(root)
		const targets = await locate(root, all, candidates, progress)
		const { found, extras, files } = await this.compare(place, root, targets, progress)
		const { items, files: placed, shared } = judge(candidates, found, extras)
		const scan = { items, shared, packages: await readPackages(place.path), ...summarize(all, found) }
		this.store(place, scan, placed, files)
	}
}

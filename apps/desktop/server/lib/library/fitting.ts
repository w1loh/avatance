import type { Library } from "."
import type { Fitting, FittingItem, FittingPrefab } from "../../../shared/types"
import type { Row } from "../db"
import { UserError } from "../errors"
import { ProgressLog } from "../progress"
import { AVAILABLE_INDEX, highest, LISTED, LIVE_RELEASE } from "./rules"

interface Source {
	productId: string
	packageId: string
	releaseId: string | null
	version: string
	hash: string
	entries: string[] | null
}

const MANUAL = `SELECT d.id product_id, p.id package_id, IIF(p.migrated_to IS NULL, r.id, NULL) release_id, r.version, f.hash, f.entries
  FROM packages p JOIN products d ON d.id = COALESCE(p.migrated_to, p.product_id)
  JOIN releases r ON r.package_id = p.id JOIN release_files f ON f.release_id = r.id
  WHERE ${LISTED} AND ${LIVE_RELEASE} AND f.kind = 'unity'`

const INDEXED = `SELECT d.id product_id, r.package_id, r.version release_id, r.version, j.value->>'sha256' hash, NULL entries
  FROM indexes i JOIN products d ON d.id = i.product_id
  JOIN index_releases r USING (package_id), json_each(r.files) j
  WHERE ${LISTED} AND ${AVAILABLE_INDEX}`

const PREFABS = `SELECT entry, path FROM asset_index a WHERE hash = ? AND path LIKE '%.prefab'
  AND EXISTS (SELECT 1 FROM asset_index m WHERE m.hash = a.hash AND m.entry = a.entry AND (m.path LIKE '%.fbx' OR m.path LIKE '%.omochi'))
  ORDER BY size DESC, path LIMIT 200`

const toSource = (row: Row): Source => ({
	productId: row.product_id,
	packageId: row.package_id,
	releaseId: row.release_id,
	version: row.version,
	hash: row.hash,
	entries: row.entries ? JSON.parse(row.entries) : null,
})

export class Fittings {
	constructor(private readonly lib: Library) {}

	private prefabs(sources: Source[]): FittingPrefab[] {
		return [...Map.groupBy(sources, (s) => s.packageId).values()].flatMap((files) => {
			const { version } = highest(files)!
			return files
				.filter((file) => file.version === version)
				.flatMap(({ releaseId, hash, entries }) =>
					this.lib
						.all(PREFABS, hash)
						.filter(({ entry }) => !entries || entries.includes(entry))
						.map(({ entry, path }) => ({ releaseId, hash, package: entry, path })),
				)
		})
	}

	private items(indexed: Source[], manual: Source[]): FittingItem[] {
		const [fromIndex, own] = [indexed, manual].map((sources) => Map.groupBy(sources, (s) => s.productId))
		return [...new Set([...fromIndex!.keys(), ...own!.keys()])].flatMap((productId) => {
			const found = this.prefabs(fromIndex!.get(productId) ?? [])
			const prefabs = found.length ? found : this.prefabs(own!.get(productId) ?? [])
			return prefabs.length ? [{ productId, prefabs }] : []
		})
	}

	async get(avatarId: string): Promise<Fitting> {
		const avatar = this.lib.avatars.list().find((a) => a.id === avatarId)
		if (!avatar) throw new UserError("アバターが見つかりません。", 404)
		const { productId } = avatar
		const sources = (sql: string, id: string | null) => this.lib.all(sql, id).map(toSource)
		const own = [INDEXED, MANUAL].map((sql) => sources(`${sql} AND d.id = ?`, productId))
		const worn = [
			sources(`${INDEXED} AND d.id IN (SELECT product_id FROM product_avatars WHERE avatar_id = ?)`, avatarId),
			sources(`${MANUAL} AND p.id IN (SELECT package_id FROM package_avatars WHERE avatar_id = ?)`, avatarId),
		]
		const hashes = new Set([...own, ...worn].flat().map((source) => source.hash))
		const waiting = [...hashes].filter((hash) =>
			this.lib.one("SELECT 1 FROM source_files WHERE hash = ? AND indexed = 0", hash),
		)
		if (waiting.length) await this.lib.assetIndex.index(new ProgressLog(), waiting)
		return {
			avatar: this.items(own[0]!, own[1]!)[0] ?? null,
			items: this.items(worn[0]!, worn[1]!).filter((item) => item.productId !== productId),
		}
	}
}

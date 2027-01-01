import { randomUUID } from "node:crypto"
import { copyFileSync, existsSync, renameSync, rmSync } from "node:fs"
import { join } from "node:path"
import type { DatabaseSync } from "node:sqlite"
import { backupPath } from "./backups"
import { databaseFile, openDatabase, transaction } from "./db"
import { UserError } from "./errors"
import type { FileStore } from "./store"

const SELLER = ["seller_keys", "seller_items", "seller_variants", "seller_versions", "seller_images"]
const FOLLOWED = ["url", "public_key", "sequence", "name", "author", "image", "fetched_at", "error"]

export interface Restoration {
	path: string
	missing: number
	stale: string[]
}

const removeDatabase = (path: string) => {
	for (const suffix of ["", "-wal", "-shm"]) rmSync(path + suffix, { force: true })
}

const texts = (db: DatabaseSync, sql: string) =>
	db
		.prepare(sql)
		.all()
		.map((row) => Object.values(row)[0] as string)

function copy(db: DatabaseSync, table: string, where = "TRUE", fixed: Record<string, string> = {}): void {
	const columns = texts(db, `SELECT name FROM pragma_table_info('${table}', 'main')`)
	db.exec(`INSERT OR IGNORE INTO main.${table} (${columns.join()})
    SELECT ${columns.map((c) => fixed[c] ?? c).join()} FROM live.${table} WHERE ${where}`)
}

function keepSettings(db: DatabaseSync): void {
	for (const table of ["settings", "motions", ...SELLER.toReversed()]) db.exec(`DELETE FROM main.${table}`)
	for (const table of ["settings", "motions", ...SELLER]) copy(db, table)
}

function keepIndexes(db: DatabaseSync): void {
	const known = "package_id IN (SELECT package_id FROM live.indexes)"
	db.exec(`UPDATE OR IGNORE main.indexes SET (${FOLLOWED.join()}) =
      (SELECT ${FOLLOWED.join()} FROM live.indexes l WHERE l.package_id = indexes.package_id) WHERE ${known};
    DELETE FROM main.index_releases WHERE ${known}`)
	copy(db, "index_releases", "package_id IN (SELECT package_id FROM main.indexes)")
}

function keepFiles(db: DatabaseSync): void {
	copy(db, "source_files", "TRUE", { indexed: "0" })
	copy(db, "booth_files")
	db.exec(`UPDATE main.booth_files SET hash = l.hash FROM live.booth_files l
    WHERE l.file_id = booth_files.file_id AND booth_files.hash IS NULL AND l.hash IS NOT NULL`)
	const unregistered = (id: string) =>
		`${id} IS NOT NULL AND ${id} NOT IN (SELECT booth_item_id FROM main.products WHERE booth_item_id IS NOT NULL)`
	copy(db, "booth_items", unregistered("item_id"))
	db.exec(`INSERT OR IGNORE INTO main.booth_items (item_id, name, shop, details, thumbnail, created_at)
    SELECT booth_item_id, name, shop, details, thumbnail, created_at FROM live.products WHERE ${unregistered("booth_item_id")}`)
}

function forgetLostFiles(db: DatabaseSync, store: FileStore): number {
	const used = new Set(texts(db, "SELECT DISTINCT hash FROM main.release_files"))
	const lost = texts(db, "SELECT hash FROM main.source_files").filter((hash) => !store.has(hash))
	const unlink = db.prepare("UPDATE main.booth_files SET hash = NULL WHERE hash = ?")
	const forget = db.prepare("DELETE FROM main.source_files WHERE hash = ?")
	for (const hash of lost) {
		unlink.run(hash)
		if (!used.has(hash)) forget.run(hash)
	}
	return lost.filter((hash) => used.has(hash)).length
}

const changedBuilds = (db: DatabaseSync) =>
	texts(
		db,
		"SELECT r.id FROM main.releases r LEFT JOIN live.releases l USING (id) WHERE r.built_sha256 IS NOT l.built_sha256",
	)

function mergeLive(db: DatabaseSync, store: FileStore): Omit<Restoration, "path"> {
	keepSettings(db)
	keepIndexes(db)
	keepFiles(db)
	const missing = forgetLostFiles(db, store)
	db.exec("UPDATE main.revisions SET n = 1 + MAX(n, (SELECT MAX(n) FROM live.revisions))")
	return { missing, stale: changedBuilds(db) }
}

export function prepareRestore(store: FileStore, name: string): Restoration {
	const source = backupPath(store.root, name)
	if (!source) throw new UserError("控えが見つかりません。", 404)
	const path = join(store.root, "tmp", `restore-${randomUUID()}.sqlite`)
	try {
		copyFileSync(source, path)
		const db = openDatabase(path)
		try {
			if (texts(db, "PRAGMA quick_check")[0] !== "ok") throw new Error("broken backup")
			db.prepare("ATTACH DATABASE ? AS live").run(databaseFile(store.root))
			return { path, ...transaction(db, () => mergeLive(db, store)) }
		} finally {
			db.close()
		}
	} catch (error) {
		removeDatabase(path)
		throw error instanceof UserError
			? error
			: new UserError("控えを読み込めません。別の日付を選択してください。", 422)
	}
}

export function applyRestore(store: FileStore, { path, stale }: Restoration): void {
	const target = databaseFile(store.root)
	try {
		if (existsSync(`${target}-wal`)) throw new Error("database in use")
		renameSync(path, target)
	} catch {
		removeDatabase(path)
		throw new UserError(
			"保存先のファイルが使用中のため、復元できません。Avatance を再起動してから再度お試しください。",
			409,
		)
	}
	for (const id of stale) rmSync(store.builtPath(id), { force: true })
}

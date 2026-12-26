import { randomUUID } from "node:crypto"
import { copyFileSync, existsSync, mkdirSync, readdirSync, renameSync, rmSync, statSync } from "node:fs"
import { join } from "node:path"
import { DatabaseSync } from "node:sqlite"
import type { Backup, BackupKind } from "../../shared/types"
import { openDatabase, transaction } from "./db"
import { UserError } from "./errors"
import type { FileStore } from "./store"
import { now } from "./time"

const KEEP: Record<BackupKind, number> = { daily: 5, update: 3, restore: 3 }
const NAME = /^library-\d{4}-\d{2}-\d{2}(?:-\d{6}-(update|restore))?\.sqlite$/
const SELLER = ["seller_keys", "seller_items", "seller_variants", "seller_versions", "seller_images"]

const folder = (dataDir: string) => join(dataDir, "backups")
const kindOf = (name: string) => (NAME.exec(name)?.[1] ?? "daily") as BackupKind
const databaseOf = (dataDir: string) => join(dataDir, "library.sqlite")
const removeDatabase = (path: string) => {
	for (const suffix of ["", "-wal", "-shm"]) rmSync(path + suffix, { force: true })
}

function names(dataDir: string): string[] {
	const dir = folder(dataDir)
	return existsSync(dir)
		? readdirSync(dir)
				.filter((name) => NAME.test(name))
				.sort()
		: []
}

export function saveBackup(db: DatabaseSync, dataDir: string, kind: BackupKind): void {
	const dir = folder(dataDir)
	const at = now()
	const name =
		kind === "daily"
			? `library-${at.slice(0, 10)}.sqlite`
			: `library-${at.slice(0, 10)}-${at.slice(11, 19).replaceAll(":", "")}-${kind}.sqlite`
	const target = join(dir, name)
	if (!existsSync(target)) {
		const part = join(dir, `${randomUUID()}.part`)
		mkdirSync(dir, { recursive: true })
		try {
			db.prepare("VACUUM INTO ?").run(part)
			renameSync(part, target)
		} finally {
			rmSync(part, { force: true })
		}
	}
	const old = names(dataDir)
		.filter((n) => kindOf(n) === kind)
		.slice(0, -KEEP[kind])
	for (const n of old) rmSync(join(dir, n), { force: true })
}

function countProducts(path: string): number | null {
	let db: DatabaseSync | undefined
	try {
		db = new DatabaseSync(path, { readOnly: true })
		return db.prepare("SELECT COUNT(*) n FROM products WHERE deleted_at IS NULL").get()!.n as number
	} catch {
		return null
	} finally {
		db?.close()
	}
}

export function listBackups(dataDir: string): Backup[] {
	return names(dataDir)
		.map((name) => {
			const path = join(folder(dataDir), name)
			return {
				name,
				kind: kindOf(name),
				createdAt: statSync(path).mtime.toISOString(),
				products: countProducts(path),
			}
		})
		.sort((a, b) => b.createdAt.localeCompare(a.createdAt))
}

function carryOver(db: DatabaseSync, store: FileStore): { missing: number; stale: string[] } {
	const columns = (table: string) =>
		db
			.prepare(`PRAGMA main.table_info(${table})`)
			.all()
			.map((c) => c.name as string)
	const copy = (table: string, where = "TRUE", fixed: Record<string, string> = {}) => {
		const list = columns(table)
		db.exec(
			`INSERT OR IGNORE INTO main.${table} (${list.join()}) SELECT ${list.map((c) => fixed[c] ?? c).join()} FROM live.${table} WHERE ${where}`,
		)
	}
	for (const table of ["settings", ...SELLER.toReversed()]) db.exec(`DELETE FROM main.${table}`)
	for (const table of ["settings", ...SELLER]) copy(table)

	copy("source_files", "TRUE", { indexed: "0" })
	copy("booth_files")
	db.exec(`UPDATE main.booth_files SET hash = l.hash FROM live.booth_files l
    WHERE l.file_id = booth_files.file_id AND booth_files.hash IS NULL AND l.hash IS NOT NULL`)
	const unknown = (id: string) =>
		`${id} IS NOT NULL AND ${id} NOT IN (SELECT booth_item_id FROM main.products WHERE booth_item_id IS NOT NULL)`
	copy("booth_items", unknown("item_id"))
	db.exec(`INSERT OR IGNORE INTO main.booth_items (item_id, name, shop, details, thumbnail, created_at)
    SELECT booth_item_id, name, shop, details, thumbnail, created_at FROM live.products WHERE ${unknown("booth_item_id")}`)

	const used = new Set(
		db
			.prepare("SELECT DISTINCT hash FROM main.release_files")
			.all()
			.map((r) => r.hash as string),
	)
	const lost = db
		.prepare("SELECT hash FROM main.source_files")
		.all()
		.map((r) => r.hash as string)
		.filter((hash) => !store.has(hash))
	const forget = db.prepare("DELETE FROM main.source_files WHERE hash = ?")
	const unlink = db.prepare("UPDATE main.booth_files SET hash = NULL WHERE hash = ?")
	for (const hash of lost) {
		unlink.run(hash)
		if (!used.has(hash)) forget.run(hash)
	}
	db.exec("UPDATE main.revisions SET n = 1 + MAX(n, (SELECT MAX(n) FROM live.revisions))")
	const stale = db
		.prepare(
			"SELECT r.id FROM main.releases r LEFT JOIN live.releases l USING (id) WHERE r.built_sha256 IS NOT l.built_sha256",
		)
		.all()
		.map((r) => r.id as string)
	return { missing: lost.filter((hash) => used.has(hash)).length, stale }
}

export interface Restoration {
	path: string
	missing: number
	stale: string[]
}

export function prepareRestore(store: FileStore, name: string): Restoration {
	const dataDir = store.root
	if (!names(dataDir).includes(name)) throw new UserError("控えが見つかりません。", 404)
	const path = join(dataDir, "tmp", `restore-${randomUUID()}.sqlite`)
	let db: DatabaseSync | undefined
	try {
		copyFileSync(join(folder(dataDir), name), path)
		db = openDatabase(path)
		if (db.prepare("PRAGMA quick_check").get()!.quick_check !== "ok") throw new Error("broken backup")
		db.prepare("ATTACH DATABASE ? AS live").run(databaseOf(dataDir))
		const target = db
		const result = transaction(target, () => carryOver(target, store))
		db.exec("DETACH DATABASE live")
		db.close()
		return { path, ...result }
	} catch (error) {
		if (db?.isOpen) db.close()
		removeDatabase(path)
		throw error instanceof UserError
			? error
			: new UserError("控えを読み込めません。別の日付を選択してください。", 422)
	}
}

export function applyRestore(store: FileStore, { path, stale }: Restoration): void {
	const target = databaseOf(store.root)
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

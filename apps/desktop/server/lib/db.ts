import { DatabaseSync } from "node:sqlite"
import { UserError } from "./errors"
import { convertLegacy } from "./legacy"
import { addRevisions } from "./revisions"
import {
	addAvatarScope,
	addBoothItems,
	addFingerprint,
	addHidden,
	addLicenses,
	rereadLicenses,
	addPlacement,
	addProjectAssets,
	addProjectMarks,
	addSets,
	addProjectItems,
	create,
} from "./schema"

export type Row = Record<string, any>
const BASE = 100
const MIGRATIONS: ((db: DatabaseSync) => void)[] = [
	create,
	addPlacement,
	addFingerprint,
	addProjectAssets,
	addProjectItems,
	addRevisions,
	addBoothItems,
	addAvatarScope,
	addLicenses,
	rereadLicenses,
	addProjectMarks,
	addSets,
	addHidden,
]
const LATEST = BASE + MIGRATIONS.length

export function openDatabase(path: string): DatabaseSync {
	const db = new DatabaseSync(path)
	db.exec(
		"PRAGMA journal_mode = WAL; PRAGMA synchronous = NORMAL; PRAGMA foreign_keys = ON; PRAGMA busy_timeout = 5000;",
	)
	let { user_version: current } = db.prepare("PRAGMA user_version").get() as { user_version: number }
	if (current > LATEST) {
		db.close()
		throw new UserError(
			"このデータは、より新しい Avatance で作成されています。最新のバージョンに更新してください。",
			503,
		)
	}
	if (current > 0 && current < BASE) {
		const from = current
		transaction(db, () => {
			convertLegacy(db, from)
			db.exec(`PRAGMA user_version = ${BASE + 1}`)
		})
		current = BASE + 1
	}
	for (let i = Math.max(current - BASE, 0); i < MIGRATIONS.length; i++) {
		transaction(db, () => {
			MIGRATIONS[i]!(db)
			db.exec(`PRAGMA user_version = ${BASE + i + 1}`)
		})
	}
	return db
}

type Hook = () => unknown
const hooks = new WeakMap<DatabaseSync, { commit: Hook[]; rollback: Hook[] }>()

const settle = (list: Hook[]) => {
	for (const hook of list)
		Promise.resolve()
			.then(hook)
			.catch(() => {})
}

export function afterCommit(db: DatabaseSync, hook: Hook): void {
	const pending = db.isTransaction && hooks.get(db)
	if (pending) pending.commit.push(hook)
	else settle([hook])
}

export function onRollback(db: DatabaseSync, hook: Hook): void {
	const pending = db.isTransaction && hooks.get(db)
	if (pending) pending.rollback.push(hook)
}

export function transaction<T>(db: DatabaseSync, run: () => T): T {
	if (db.isTransaction) return run()
	const pending = { commit: [] as Hook[], rollback: [] as Hook[] }
	db.exec("BEGIN IMMEDIATE")
	hooks.set(db, pending)
	try {
		const result = run()
		db.exec("COMMIT")
		hooks.delete(db)
		settle(pending.commit)
		return result
	} catch (error) {
		hooks.delete(db)
		db.exec("ROLLBACK")
		settle(pending.rollback)
		throw error
	}
}

import { randomUUID } from "node:crypto"
import { existsSync, mkdirSync, readdirSync, renameSync, rmSync, statSync } from "node:fs"
import { cp } from "node:fs/promises"
import { join } from "node:path"
import { DatabaseSync } from "node:sqlite"
import type { Backup, BackupKind } from "../../shared/types"
import { now } from "./time"

const KEEP: Record<BackupKind, number> = { daily: 5, update: 3, restore: 3 }
const NAME = /^library-\d{4}-\d{2}-\d{2}(?:-\d{6}-(update|restore))?\.sqlite$/

const folder = (dataDir: string) => join(dataDir, "backups")
const kindOf = (name: string) => (NAME.exec(name)?.[1] ?? "daily") as BackupKind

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

export function backupPath(dataDir: string, name: string): string | null {
	return names(dataDir).includes(name) ? join(folder(dataDir), name) : null
}

export async function copyBackups(from: string, to: string): Promise<void> {
	for (const name of names(from))
		await cp(join(folder(from), name), join(folder(to), name), { preserveTimestamps: true })
}

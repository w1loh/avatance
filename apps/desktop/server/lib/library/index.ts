import { existsSync, mkdirSync } from "node:fs"
import { readdir, rm } from "node:fs/promises"
import { join } from "node:path"
import type { DatabaseSync, SQLInputValue, StatementSync } from "node:sqlite"
import type { Domain, Revisions } from "../../../shared/types"
import { AssetIndex } from "../assets"
import { openDatabase, type Row } from "../db"
import { isReserved } from "../inspect"
import type { Holder } from "../repository-names"
import { type Counter, readRevisions } from "../revisions"
import { FileStore } from "../store"
import { now } from "../time"
import { Access } from "./access"
import { Avatars } from "./avatars"
import { Booth } from "./booth"
import { ReleaseBuilder } from "./builder"
import { Files } from "./files"
import { Folders } from "./folders"
import { Labels } from "./labels"
import { Packages } from "./packages"
import { Products } from "./products"
import { Releases } from "./releases"
import { Sets } from "./sets"
import { Sharing } from "./sharing"
import { Thumbnails } from "./thumbnails"

export class Library {
	readonly db: DatabaseSync
	private readonly statements = new Map<string, StatementSync>()
	private readonly memos = new Map<string, { stamp: string; value: unknown }>()
	readonly store: FileStore
	readonly access = new Access(this)
	readonly files = new Files(this)
	readonly products = new Products(this)
	readonly thumbnails = new Thumbnails(this)
	readonly labels = new Labels(this)
	readonly folders = new Folders(this)
	readonly sets = new Sets(this)
	readonly avatars = new Avatars(this)
	readonly packages = new Packages(this)
	readonly releases = new Releases(this)
	readonly builder = new ReleaseBuilder(this)
	readonly sharing = new Sharing(this)
	readonly booth = new Booth(this)
	readonly assetIndex = new AssetIndex(this)
	holdersOf: (vpmName: string) => Holder[] = () => []

	constructor(readonly dataDir: string) {
		mkdirSync(dataDir, { recursive: true })
		this.store = new FileStore(dataDir)
		this.db = openDatabase(join(dataDir, "library.sqlite"))
	}

	close(): void {
		this.db.close()
	}

	private statement(sql: string): StatementSync {
		let statement = this.statements.get(sql)
		if (!statement) this.statements.set(sql, (statement = this.db.prepare(sql)))
		return statement
	}

	all(sql: string, ...args: SQLInputValue[]): Row[] {
		return this.statement(sql).all(...args) as Row[]
	}

	one(sql: string, ...args: SQLInputValue[]): Row | undefined {
		return this.statement(sql).get(...args) as Row | undefined
	}

	run(sql: string, ...args: SQLInputValue[]): number {
		return Number(this.statement(sql).run(...args).changes)
	}

	private counters(): { domain: string; n: number }[] {
		return this.all("SELECT domain, n FROM revisions") as { domain: string; n: number }[]
	}

	revisions(): Revisions {
		return readRevisions(this.counters())
	}

	touch(domain: Domain): void {
		this.run("UPDATE revisions SET n = n + 1 WHERE domain = ?", domain)
	}

	memo<T>(name: string, domains: readonly Counter[], compute: () => T): T {
		if (this.db.isTransaction) return compute()
		const counters = this.counters()
		const stamp = domains.map((d) => counters.find((c) => c.domain === d)?.n).join()
		const known = this.memos.get(name)
		if (known?.stamp === stamp) return known.value as T
		const value = compute()
		this.memos.set(name, { stamp, value })
		return value
	}

	setting(key: string): string | null {
		return this.one("SELECT value FROM settings WHERE key = ?", key)?.value ?? null
	}

	setSetting(key: string, value: string | null): void {
		if (value === null) this.run("DELETE FROM settings WHERE key = ?", key)
		else
			this.run(
				"INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value",
				key,
				value,
			)
	}

	claimed(vpmName: string): string | null {
		if (isReserved(vpmName)) return `VRChat と Unity の公式パッケージの名前（${vpmName}）は使用不可です。`
		const owner = this.holdersOf(vpmName)[0]?.name
		return owner ? `同名のパッケージ（${vpmName}）が VCC・ALCOM のリポジトリ「${owner}」に存在します。` : null
	}

	async backup(keep = 5): Promise<void> {
		const dir = join(this.dataDir, "backups")
		mkdirSync(dir, { recursive: true })
		const target = join(dir, `library-${now().slice(0, 10)}.sqlite`)
		if (!existsSync(target)) this.db.prepare("VACUUM INTO ?").run(target)
		const old = (await readdir(dir))
			.filter((name) => /^library-\d{4}-\d{2}-\d{2}\.sqlite$/.test(name))
			.sort()
			.slice(0, -keep)
		for (const name of old) await rm(join(dir, name), { force: true })
	}
}

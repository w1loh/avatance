import { rmSync } from "node:fs"
import { join } from "node:path"
import type { DatabaseSync } from "node:sqlite"
import { describe, expect, it } from "vitest"
import { openDatabase } from "../server/lib/db"
import { LEGACY } from "../server/lib/legacy"
import { addAvatars } from "../server/lib/schema"
import { legacyDatabase, tempDir } from "./fixtures"

const shape = (db: DatabaseSync) => {
	const tables = db
		.prepare("SELECT name FROM sqlite_master WHERE type = 'table' ORDER BY name")
		.all()
		.map((t) => t.name as string)
	return Object.fromEntries(
		tables.map((name) => [
			name,
			{
				columns: db
					.prepare(`PRAGMA table_xinfo(${name})`)
					.all()
					.map(({ cid: _cid, ...c }) => c)
					.sort((a, b) => String(a.name).localeCompare(String(b.name))),
				keys: db
					.prepare(`PRAGMA foreign_key_list(${name})`)
					.all()
					.map(({ id: _id, seq: _seq, ...k }) => k)
					.sort((a, b) => String(a.from).localeCompare(String(b.from))),
				indexes: db
					.prepare(`SELECT name, sql FROM sqlite_master WHERE type = 'index' AND tbl_name = ? ORDER BY name`)
					.all(name)
					.map((i) => ({ ...i })),
			},
		]),
	)
}

describe("データベースの構成", () => {
	it("旧形式のデータを新規作成と同じ構成に変換する", () => {
		const dir = tempDir()
		const fresh = openDatabase(join(dir, "fresh.sqlite"))
		legacyDatabase(join(dir, "old.sqlite"), LEGACY.length).close()
		const old = openDatabase(join(dir, "old.sqlite"))
		expect(shape(old)).toEqual(shape(fresh))
		const triggers = (db: DatabaseSync) =>
			db
				.prepare("SELECT name FROM sqlite_master WHERE type = 'trigger' ORDER BY name")
				.all()
				.map((t) => t.name)
		expect(triggers(old)).toEqual(triggers(fresh))
		expect(triggers(fresh).length).toBeGreaterThan(80)
		const version = (db: DatabaseSync) => db.prepare("PRAGMA user_version").get()!.user_version
		expect(version(old)).toBe(version(fresh))
		expect(old.prepare("SELECT COUNT(*) n FROM avatars").get()).toEqual(
			fresh.prepare("SELECT COUNT(*) n FROM avatars").get(),
		)
		fresh.close()
		old.close()
		rmSync(dir, { recursive: true, force: true })
	})
	it("外部キーに索引がある", () => {
		const dir = tempDir()
		const db = openDatabase(join(dir, "a.sqlite"))
		const missing = Object.entries(shape(db)).flatMap(([table, { keys }]) =>
			keys
				.filter(
					(k) =>
						!db
							.prepare(`PRAGMA index_list(${table})`)
							.all()
							.some((i) => db.prepare(`PRAGMA index_info(${String(i.name)})`).get()?.name === k.from),
				)
				.map((k) => `${table}.${String(k.from)}`),
		)
		expect(missing).toEqual([])
		db.close()
		rmSync(dir, { recursive: true, force: true })
	})
})

it("登録済みのアバターを維持し、追加された組み込みのアバターを登録する", () => {
	const db = openDatabase(":memory:")
	const row = (name: string) => db.prepare("SELECT name, aliases FROM avatars WHERE name = ?").get(name)
	const before = db.prepare("SELECT name, aliases FROM avatars ORDER BY name").all()
	addAvatars(db)
	expect(db.prepare("SELECT name, aliases FROM avatars ORDER BY name").all()).toEqual(before)
	db.exec(`DELETE FROM avatars WHERE name IN ('連翹', '桔梗', 'Azure');
		UPDATE avatars SET name = 'Stier', aliases = '["うちの子"]' WHERE name = 'シュティーアー'`)
	addAvatars(db)
	expect(row("連翹")).toEqual({ name: "連翹", aliases: '["rengyo"]' })
	expect(row("Azure")).toEqual({ name: "Azure", aliases: "[]" })
	expect(row("桔梗")).toBeUndefined()
	expect(row("シュティーアー")).toBeUndefined()
	expect(JSON.parse(row("Stier")!.aliases as string)).toEqual(["うちの子", "シュティーアー", "シュティーア"])
	db.close()
})

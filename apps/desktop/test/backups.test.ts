import { existsSync, readdirSync, rmSync, utimesSync, writeFileSync } from "node:fs"
import { join } from "node:path"
import { DatabaseSync } from "node:sqlite"
import { afterEach, beforeEach, expect, it } from "vitest"
import { listBackups } from "../server/lib/backups"
import { Library } from "../server/lib/library"
import { applyRestore, prepareRestore } from "../server/lib/library-restore"
import { dropRevisionTriggers } from "../server/lib/revisions"
import { stream, tempDir, unityPackage, zip } from "./fixtures"

let dir: string
let lib: Library
beforeEach(() => {
	dir = tempDir()
	lib = new Library(dir)
})
afterEach(() => {
	lib.close()
	rmSync(dir, { recursive: true, force: true })
})

const register = async (name: string, itemId: string) => {
	const data = await zip({ "a.unitypackage": await unityPackage({ [`Assets/${name}/a.png`]: name }) })
	const { hash } = await lib.files.importStream(stream(data), `${name}.zip`)
	const id = lib.releases.saveDraft({
		product: { name, shop: "店", url: `https://booth.pm/ja/items/${itemId}` },
		label: "",
		version: "1.0.0",
		files: [{ hash, kind: "unity" }],
	} as never)
	await lib.releases.finalize(id, true)
	const { productId } = lib.packages.get(lib.releases.get(id).packageId)
	return { id, hash, productId }
}
const restore = (name = listBackups(dir).find((b) => b.kind === "daily")!.name) => {
	const restoration = prepareRestore(lib.store, name)
	lib.backup("restore")
	lib.close()
	applyRestore(lib.store, restoration)
	lib = new Library(dir)
	return restoration
}
const names = () => lib.products.list().map((p) => p.name)

it("登録情報を戻し、後から追加したファイルと設定と販売者の鍵を残す", async () => {
	const coat = await register("コート", "10")
	lib.products.patch(coat.productId, { note: "以前" })
	lib.backup()
	const { library } = lib.revisions()

	lib.products.patch(coat.productId, { note: "以後" })
	const boots = await register("ブーツ", "20")
	lib.setSetting("blurAdult", "0")
	lib.run(
		"INSERT INTO seller_keys (id, name, public_key, secret, created_at) VALUES ('k', '鍵', 'public', 'secret', '2026-01-01')",
	)
	const before = lib.revisions()

	expect(restore()).toMatchObject({ missing: 0 })
	expect(names()).toEqual(["コート"])
	expect(lib.products.get(coat.productId).note).toBe("以前")
	expect(lib.files.inbox()).toMatchObject([{ hash: boots.hash, name: "ブーツ.zip" }])
	expect(lib.setting("blurAdult")).toBe("0")
	expect(lib.one("SELECT secret FROM seller_keys")).toEqual({ secret: "secret" })
	expect(lib.one("SELECT indexed FROM source_files WHERE hash = ?", boots.hash)).toEqual({ indexed: 0 })
	expect(before.library).toBeGreaterThan(library)
	expect(lib.revisions().library).toBeGreaterThan(before.library)
	expect(lib.all("PRAGMA foreign_key_check")).toEqual([])
	expect(readdirSync(join(dir, "tmp"))).toEqual([])
})

it("復元の直前の状態にも戻せる", async () => {
	await register("コート", "10")
	lib.backup()
	await register("ブーツ", "20")
	restore()
	expect(names()).toEqual(["コート"])
	restore(listBackups(dir).find((b) => b.kind === "restore")!.name)
	expect(names().toSorted()).toEqual(["コート", "ブーツ"].toSorted())
	expect(lib.files.inbox()).toEqual([])
})

it("完全に削除した商品を戻し、足りないファイルの件数を示す", async () => {
	const coat = await register("コート", "10")
	const { hash: loose } = await lib.files.importStream(stream(await zip({ "b.txt": "b" })), "b.zip")
	lib.backup()
	lib.run("DELETE FROM products")
	lib.run("DELETE FROM source_files")
	await lib.store.remove(coat.hash)
	await lib.store.remove(loose)
	expect(restore().missing).toBe(1)
	expect(names()).toEqual(["コート"])
	expect(lib.files.inbox()).toEqual([])
})

it("内容の変わったパッケージの生成物だけを消す", async () => {
	const coat = await register("コート", "10")
	const boots = await register("ブーツ", "20")
	lib.backup()
	for (const { id } of [coat, boots]) writeFileSync(lib.store.builtPath(id), "built")
	lib.run("UPDATE releases SET built_sha256 = 'changed' WHERE id = ?", coat.id)
	expect(restore().stale).toEqual([coat.id])
	expect(existsSync(lib.store.builtPath(coat.id))).toBe(false)
	expect(existsSync(lib.store.builtPath(boots.id))).toBe(true)
})

it("配布の停止と取得の順番は、今の内容を保つ", () => {
	const product = lib.products.create({ name: "衣装", kind: "indexed" })
	const other = lib.products.create({ name: "帽子", kind: "indexed" })
	const index = (id: string, productId: string, sequence: number) =>
		lib.run(
			"INSERT INTO indexes (package_id, product_id, url, public_key, name, author, sequence) VALUES (?, ?, ?, 'key', '衣装', '', ?)",
			id,
			productId,
			`https://shop.example/${id}`,
			sequence,
		)
	const version = (id: string, name: string, blocked: string | null) =>
		lib.run(
			"INSERT INTO index_releases (package_id, version, manifest, files, blocked) VALUES (?, ?, '{}', '[]', ?)",
			id,
			name,
			blocked,
		)
	index("a", product, 1)
	version("a", "1.0.0", null)
	index("b", other, 1)
	version("b", "1.0.0", null)
	lib.backup()
	lib.run("UPDATE indexes SET sequence = 2 WHERE package_id = 'a'")
	lib.run("UPDATE index_releases SET blocked = '停止' WHERE package_id = 'a'")
	version("a", "1.1.0", null)
	lib.run("DELETE FROM indexes WHERE package_id = 'b'")
	index("c", lib.products.create({ name: "靴", kind: "indexed" }), 5)
	version("c", "1.0.0", null)
	restore()
	expect(lib.all("SELECT package_id id, sequence FROM indexes ORDER BY id")).toEqual([
		{ id: "a", sequence: 2 },
		{ id: "b", sequence: 1 },
	])
	expect(lib.all("SELECT package_id id, version, blocked FROM index_releases ORDER BY id, version")).toEqual([
		{ id: "a", version: "1.0.0", blocked: "停止" },
		{ id: "a", version: "1.1.0", blocked: null },
		{ id: "b", version: "1.0.0", blocked: null },
	])
})

it("壊れた控えと一覧にない名前を拒否し、今の状態を保つ", async () => {
	await register("コート", "10")
	const name = "library-2026-01-01.sqlite"
	lib.backup()
	writeFileSync(join(dir, "backups", name), "broken")
	expect(listBackups(dir).find((b) => b.name === name)).toMatchObject({ kind: "daily", products: null })
	expect(() => prepareRestore(lib.store, name)).toThrow("控えを読み込めません")
	expect(() => prepareRestore(lib.store, "../library.sqlite")).toThrow("控えが見つかりません")
	expect(names()).toEqual(["コート"])
	expect(readdirSync(join(dir, "tmp"))).toEqual([])
})

it("データの形式を更新する直前に控えを保存する", () => {
	const path = join(dir, "library.sqlite")
	const version = lib.one("PRAGMA user_version")!.user_version as number
	lib.close()
	const db = new DatabaseSync(path)
	dropRevisionTriggers(db)
	db.exec(`ALTER TABLE projects DROP COLUMN cover;
ALTER TABLE project_avatars DROP COLUMN face;
ALTER TABLE project_avatars DROP COLUMN load; PRAGMA user_version = ${version - 1}`)
	db.close()
	lib = new Library(dir)
	expect(lib.one("PRAGMA user_version")).toEqual({ user_version: version })
	const [backup] = listBackups(dir)
	expect(backup).toMatchObject({ kind: "update", products: 0 })
	const saved = new DatabaseSync(join(dir, "backups", backup!.name), { readOnly: true })
	expect(saved.prepare("PRAGMA user_version").get()).toEqual({ user_version: version - 1 })
	saved.close()
	restore(backup!.name)
	expect(lib.one("PRAGMA user_version")).toEqual({ user_version: version })
})

it("種類ごとに新しい控えだけを残す", () => {
	lib.backup()
	lib.backup("restore")
	const at = new Date("2020-01-01")
	for (let day = 1; day <= 7; day++) {
		const path = join(dir, "backups", `library-2020-01-0${day}.sqlite`)
		writeFileSync(path, "")
		utimesSync(path, at, at)
	}
	lib.backup()
	const kinds = listBackups(dir).map((b) => b.kind)
	expect(kinds.filter((k) => k === "daily")).toHaveLength(5)
	expect(kinds.filter((k) => k === "restore")).toHaveLength(1)
})

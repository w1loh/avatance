import { readdirSync, rmSync, writeFileSync } from "node:fs"
import { join } from "node:path"
import { DatabaseSync } from "node:sqlite"
import { afterEach, beforeEach, describe, expect, it } from "vitest"
import { ZipReader } from "../server/lib/archive"
import { buildPackage } from "../server/lib/build"
import { openDatabase } from "../server/lib/db"
import { LEGACY } from "../server/lib/legacy"
import { Library } from "../server/lib/library"
import type { DraftInput } from "../server/lib/library/inputs"
import { manualEntries } from "../server/lib/listing"
import { ProgressLog } from "../server/lib/progress"
import { extractAssets } from "../server/lib/unitypackage"
import { FAVORITES } from "../shared/types"
import { guidOf, legacyDatabase, stream, tempDir, unityPackage, zip, zipWithRawName } from "./fixtures"

let lib: Library
beforeEach(() => {
	lib = new Library(tempDir())
})
afterEach(() => {
	lib.close()
	rmSync(lib.dataDir, { recursive: true, force: true })
})

const add = async (name: string, data: Buffer) => (await lib.files.importStream(stream(data), name)).hash
const outfit = (extra: Record<string, string | null> = {}) =>
	unityPackage({ "Assets/Shop": null, "Assets/Shop/cloth.png": "cloth", ...extra })
const draft = (hashes: string[], input: Partial<DraftInput> = {}) =>
	lib.releases.saveDraft({
		product: input.productId ? undefined : { name: "衣装A", shop: "ショップ" },
		label: "1.0",
		version: "1.0.0",
		files: hashes.map((hash) => ({ hash, kind: "unity" as const })),
		...input,
	})
const categoryOf = (name: string) => lib.labels.list("categories").find((c) => c.name === name)!.id
const boothProduct = (itemId: string, name: string) => {
	const id = lib.products.create({ name, shop: "店" })
	lib.run("UPDATE products SET booth_item_id = ? WHERE id = ?", itemId, id)
	return id
}
async function contents(releaseId: string): Promise<Record<string, string>> {
	return ZipReader.use(await lib.builder.packageFile(releaseId), async (reader) => {
		const files: Record<string, string> = {}
		for (const entry of reader.entries) files[entry.path] = (await reader.read(entry, 1e6)).toString()
		return files
	})
}

describe("取り込み", () => {
	it("同じ中身は1つだけ保存する", async () => {
		const data = await zip({ "a.txt": "a" })
		expect(await add("a.zip", data)).toBe(await add("b.zip", data))
		expect(lib.files.inbox()).toHaveLength(1)
	})
	it("CP932 のファイル名を読む", async () => {
		const name = Buffer.from("97989770 8b4b96f1 2e747874".replaceAll(" ", ""), "hex")
		const hash = await add("a.zip", await zipWithRawName(name, "x"))
		expect(lib.files.get(hash).inspection.docs).toEqual(["利用規約.txt"])
	})
	it.each(["../evil.txt", "/evil.txt", "C:/evil.txt", "..\\evil.txt", "a/../../b.txt", "CON.txt"])(
		"危険な名前 %s を拒否する",
		async (name) => {
			const hash = await add("a.zip", await zipWithRawName(Buffer.from(name), "x"))
			expect(lib.files.get(hash).inspection.error).toContain("安全に展開不可能")
		},
	)
	it("壊れた ZIP でも取り込みは失敗せず、理由が残る", async () => {
		expect(lib.files.get(await add("a.zip", Buffer.from("broken"))).inspection.error).toBeTruthy()
	})
})

describe("対応アバター", () => {
	it("既存の指定を保って追加する", async () => {
		const { packageId } = lib.releases.get(
			draft([await add("a.zip", await zip({ "a.unitypackage": await outfit() }))], { avatars: ["しなの"] }),
		)
		const { productId } = lib.packages.get(packageId)
		lib.avatars.add(productId, ["桔梗", "しなの"])
		expect(lib.packages.get(packageId).avatars.sort()).toEqual(["しなの", "桔梗"].sort())
	})
	it("リリースのない商品にもインデックス管理の商品にも追加する", () => {
		const id = lib.products.create({ name: "衣装B" })
		lib.avatars.add(id, ["桔梗"])
		expect(lib.products.list().find((p) => p.id === id)!.avatars).toEqual(["桔梗"])
		const indexed = lib.products.create({ name: "衣装C", kind: "indexed" })
		lib.avatars.add(indexed, ["桔梗"])
		expect(lib.products.list().find((p) => p.id === indexed)!.avatars).toEqual(["桔梗"])
	})
})

describe("種類とタグ", () => {
	it("名前の変更を割り当て済みの商品に反映し、削除で解除する", () => {
		const id = lib.products.create({ name: "衣装B" })
		lib.products.patch(id, { categoryId: categoryOf("髪型"), tags: ["夏", "冬"] })
		const tag = lib.labels.list("tags").find((t) => t.name === "夏")!
		lib.labels.rename("categories", categoryOf("髪型"), "ヘア")
		expect(tag.icon).toBe("tag")
		lib.labels.rename("tags", tag.id, "夏服", "sun")
		expect(lib.labels.list("tags").find((t) => t.id === tag.id)).toMatchObject({ name: "夏服", icon: "sun" })
		expect(lib.products.get(id)).toMatchObject({ categoryId: categoryOf("ヘア"), tags: ["冬", "夏服"].sort() })
		expect(() => lib.labels.rename("tags", tag.id, "冬")).toThrow("すでに存在")
		expect(() => lib.labels.add("categories", "ヘア")).toThrow("すでに存在")
		lib.labels.delete("categories", categoryOf("ヘア"))
		lib.labels.delete("tags", tag.id)
		expect(lib.products.get(id)).toMatchObject({ categoryId: null, tags: ["冬"] })
	})
	it("組み込みの種類を削除後に追加すると、BOOTH との対応も復元する", async () => {
		const id = boothProduct("9", "靴A")
		const shoes = categoryOf("靴")
		lib.labels.delete("categories", shoes)
		expect(lib.labels.add("categories", "靴")).toBe(shoes)
		lib.labels.rename("categories", shoes, "シューズ")
		await lib.booth.addDetails({ itemId: "9", details: { category: "3D靴", tags: [], options: [] } })
		expect(lib.products.get(id).categoryId).toBe(shoes)
	})
	it("同名の既存フォルダを、組み込みのお気に入りに統合する", () => {
		const dir = tempDir()
		const path = join(dir, "old.sqlite")
		const old = legacyDatabase(path, 5)
		old.exec(`INSERT INTO folders VALUES ('f', 'お気に入り', NULL), ('g', '冬', 'f');
      INSERT INTO products (id, kind, name, folder_id, created_at) VALUES ('a', 'manual', 'x', 'f', ''), ('b', 'manual', 'y', 'g', '')`)
		old.close()
		const db = openDatabase(path)
		expect(
			db
				.prepare("SELECT id, parent_id, icon FROM folders ORDER BY id")
				.all()
				.map((r) => ({ ...r })),
		).toEqual([
			{ id: FAVORITES, parent_id: null, icon: "star" },
			{ id: "g", parent_id: FAVORITES, icon: "folder" },
		])
		expect(
			db
				.prepare("SELECT folder_id FROM products ORDER BY id")
				.all()
				.map((r) => r.folder_id),
		).toEqual([FAVORITES, "g"])
		db.close()
		rmSync(dir, { recursive: true, force: true })
	})
	it("確定前の BOOTH の商品と除外した商品を、BOOTH の商品情報に移す", () => {
		const dir = tempDir()
		const path = join(dir, "old.sqlite")
		const old = legacyDatabase(path, LEGACY.length)
		old.exec(`INSERT INTO products (id, kind, name, shop, booth_item_id, registered, ignored, created_at) VALUES
      ('a', 'manual', '未確定', '店', '1', 0, 0, ''), ('b', 'manual', '除外', '店', '2', 1, 1, ''),
      ('c', 'manual', '登録済み', '店', '3', 1, 0, '')`)
		old.exec(`INSERT INTO products (id, kind, name, shop, booth_item_id, registered, ignored, created_at, deleted_at)
      VALUES ('d', 'manual', '削除済み', '店', '4', 0, 0, '', '2026-01-01')`)
		old.close()
		const db = openDatabase(path)
		expect(
			db
				.prepare("SELECT item_id, name, ignored FROM booth_items ORDER BY item_id")
				.all()
				.map((r) => ({ ...r })),
		).toEqual([
			{ item_id: "1", name: "未確定", ignored: 0 },
			{ item_id: "2", name: "除外", ignored: 1 },
		])
		expect(
			db
				.prepare("SELECT id FROM products ORDER BY id")
				.all()
				.map((r) => r.id),
		).toEqual(["c", "d"])
		expect(
			db
				.prepare(
					"SELECT avatar_scope FROM categories WHERE id IN ('0000000000000001', '0000000000000002', '0000000000000010') ORDER BY id",
				)
				.all()
				.map((r) => r.avatar_scope),
		).toEqual(["self", "wearable", "none"])
		db.close()
		rmSync(dir, { recursive: true, force: true })
	})
	it("旧版のデータを移行する", () => {
		const dir = tempDir()
		const path = join(dir, "old.sqlite")
		legacyDatabase(path, 3).close()
		const old = new DatabaseSync(path)
		for (const [id, category] of [
			["a", "3D髪型"],
			["b", "独自"],
			["c", ""],
		])
			old.prepare(
				`INSERT INTO products (id, kind, name, category, created_at) VALUES (?, 'manual', 'x', ?, '')`,
			).run(id!, category!)
		old.exec(`INSERT INTO product_tags VALUES ('a', '夏'), ('b', '夏'), ('b', '冬')`)
		old.close()
		const db = openDatabase(path)
		expect(
			db
				.prepare("SELECT c.name FROM products p LEFT JOIN categories c ON c.id = p.category_id ORDER BY p.id")
				.all()
				.map((r) => r.name),
		).toEqual(["髪型", "独自", null])
		expect(
			db
				.prepare("SELECT product_id || t.name v FROM product_tags JOIN tags t ON t.id = tag_id ORDER BY v")
				.all()
				.map((r) => r.v)
				.sort(),
		).toEqual(["a夏", "b冬", "b夏"].sort())
		expect(db.prepare("PRAGMA foreign_key_check").all()).toEqual([])
		db.close()
		rmSync(dir, { recursive: true, force: true })
	})
})

describe("アバター辞書", () => {
	const avatar = (name: string) => lib.avatars.list().find((a) => a.name === name)
	it("別名で入力しても辞書の名前に統一し、未登録の名前は追加する", () => {
		const id = lib.products.create({ name: "衣装B" })
		lib.avatars.add(id, ["Kikyo", "桔梗", "うちの子"])
		expect(lib.products.list()[0]!.avatars.sort()).toEqual(["うちの子", "桔梗"].sort())
		expect(avatar("うちの子")).toMatchObject({ aliases: [] })
	})
	it("未登録の名前が重複していても1件だけ追加する", () => {
		const id = lib.products.create({ name: "衣装C" })
		expect(() => lib.avatars.add(id, ["NewAva", "newava", "NewAva"])).not.toThrow()
		expect(lib.avatars.list().filter((a) => a.name.toLowerCase() === "newava")).toHaveLength(1)
	})
	it("名前の変更を商品に反映し、以前の名前を別名に残す", async () => {
		const id = lib.products.create({ name: "衣装B" })
		lib.avatars.add(id, ["桔梗"])
		lib.avatars.save(avatar("桔梗")!.id, { name: "ききょう", aliases: ["KIKYO", "kikyo", " Bellflower "] })
		expect(lib.products.list()[0]!.avatars).toEqual(["ききょう"])
		expect(avatar("ききょう")!.aliases).toEqual(["kikyo", "bellflower", "桔梗"])
		const hash = await add("dress_bellflower.zip", await zip({ "a.unitypackage": await outfit() }))
		expect(lib.files.inbox().find((f) => f.hash === hash)!.suggestion.avatars).toEqual(["ききょう"])
		lib.avatars.delete(avatar("ききょう")!.id)
		expect(lib.products.list()[0]!.avatars).toEqual([])
		expect(lib.files.inbox().find((f) => f.hash === hash)!.suggestion.avatars).toEqual([])
	})
	it("重複と、汎用の変更を拒否する", () => {
		expect(() => lib.avatars.save(null, { name: "しなの", aliases: [] })).toThrow("すでに存在")
		expect(() => lib.avatars.save(null, { name: "Shinano", aliases: [] })).toThrow("「しなの」として登録済み")
		const { id } = avatar("汎用")!
		expect(() => lib.avatars.delete(id)).toThrow("削除不可")
		expect(() => lib.avatars.save(id, { name: "全部", aliases: [] })).toThrow("変更不可")
		expect(lib.avatars.save(id, { name: "汎用", aliases: ["どれでも"] })).toBe(id)
	})
	it("旧版の割り当てを、辞書の名前に統合して移行する", () => {
		const dir = tempDir()
		const path = join(dir, "old.sqlite")
		const old = legacyDatabase(path, 4)
		old.exec(`INSERT INTO products (id, kind, name, created_at) VALUES ('a', 'manual', 'x', '');
      INSERT INTO packages (id, product_id, name, vpm_name, created_at) VALUES ('p', 'a', '本体', 'v', '');
      INSERT INTO package_avatars VALUES ('p', 'Sio'), ('p', 'しお'), ('p', '独自');
      INSERT INTO avatar_products VALUES ('びしょぬれのしずくさん', 'a')`)
		old.close()
		const db = openDatabase(path)
		expect(
			db
				.prepare("SELECT a.name FROM package_avatars JOIN avatars a ON a.id = avatar_id")
				.all()
				.map((r) => r.name as string)
				.sort(),
		).toEqual(["しお", "独自"].sort())
		expect(
			db
				.prepare("SELECT a.name FROM avatar_products JOIN avatars a ON a.id = avatar_id")
				.all()
				.map((r) => r.name),
		).toEqual(["しずく"])
		expect(db.prepare("PRAGMA foreign_key_check").all()).toEqual([])
		db.close()
		rmSync(dir, { recursive: true, force: true })
	})
})

describe("BOOTH の情報", () => {
	const pixel = `data:image/png;base64,${Buffer.from("png").toString("base64")}`
	const product = { itemId: "9", name: "セーラー服", shop: "店" }
	const details = { category: "3D衣装", tags: ["しなの", "Kikyo", "VRChat"], options: ["マヌカ用"] }
	const download = async (name: string, content = name) => {
		const path = join(lib.dataDir, name)
		writeFileSync(path, await zip({ "a.unitypackage": await outfit({ "Assets/Shop/x.png": content }) }))
		return (await lib.booth.import(path, String(content.length + 100), product))!
	}
	const register = (hash: string, input: Partial<DraftInput> = {}) => {
		const releaseId = draft([hash], { product: { name: product.name, boothItemId: product.itemId }, ...input })
		return { releaseId, id: lib.packages.get(lib.releases.get(releaseId).packageId).productId }
	}
	it("不足する情報だけを求め、リリースの作成時に商品へ引き継ぐ", async () => {
		const file = await download("sailor_v1.0.zip")
		expect(lib.booth.wanted(["9", "10"])).toEqual([{ itemId: "9", thumbnail: true, details: true }])
		expect(await lib.booth.addDetails({ itemId: "9", details, thumbnail: pixel })).toEqual([])
		expect(lib.products.list()).toEqual([])
		expect(lib.files.inbox().find((f) => f.hash === file.hash)!.suggestion).toMatchObject({
			productId: null,
			name: "セーラー服",
			booth: { itemId: "9", shop: "店", categoryId: categoryOf("衣装"), thumbnail: expect.any(String) },
			packageName: "本体",
			avatars: ["しなの", "桔梗", "マヌカ"],
		})
		const { id } = register(file.hash)
		expect(lib.products.get(id)).toMatchObject({
			name: "セーラー服",
			shop: "店",
			boothItemId: "9",
			categoryId: categoryOf("衣装"),
			sourceTags: details.tags,
			thumbnail: expect.any(String),
		})
		expect(lib.files.inbox()).toEqual([])
	})
	it("ファイル名にアバター名がある場合は、パッケージを分ける", async () => {
		const file = await download("sailor_Shinano_v1.0.zip")
		await lib.booth.addDetails({ itemId: "9", details })
		expect(lib.files.inbox().find((f) => f.hash === file.hash)!.suggestion).toMatchObject({
			packageName: "しなの用",
			avatars: ["しなの"],
		})
	})
	it("利用者の変更を上書きしない", async () => {
		const file = await download("a.zip")
		const { id, releaseId } = register(file.hash, { avatars: ["萌"] })
		lib.products.patch(id, { categoryId: categoryOf("装飾品"), shop: "別の店" })
		await lib.booth.addDetails({ itemId: "9", shop: "店", details })
		expect(lib.products.list()[0]).toMatchObject({
			categoryId: categoryOf("装飾品"),
			shop: "別の店",
			avatars: ["萌"],
		})
		expect(lib.packages.get(lib.releases.get(releaseId).packageId).avatars).toEqual(["萌"])
	})
	it("ダウンロードしただけでは商品を作らず、リリースの作成で作る", async () => {
		const file = await download("a.zip")
		expect(lib.products.list()).toEqual([])
		expect(lib.products.countStale("9999")).toBe(0)
		const { releaseId } = register(file.hash)
		expect(lib.products.list()).toMatchObject([{ name: "セーラー服", boothItemId: "9" }])
		expect(() => register(file.hash)).toThrow("すでに登録")
		await lib.releases.delete(releaseId)
		expect(lib.products.list()).toEqual([])
		expect(lib.files.inbox()[0]!.suggestion.booth?.itemId).toBe("9")
		await lib.releases.finalize(register(file.hash).releaseId)
		expect(lib.products.countStale("9999")).toBe(1)
	})
	it("BOOTH の情報と画像は、登録で商品へ移し、商品の削除で戻す", async () => {
		const file = await download("a.zip")
		await lib.booth.addDetails({ itemId: "9", details, thumbnail: pixel })
		const thumbnails = () => readdirSync(join(lib.dataDir, "thumbnails"))
		const image = lib.booth.item("9")!.thumbnail
		const { id, releaseId } = register(file.hash)
		expect([lib.booth.item("9"), lib.products.get(id).thumbnail, thumbnails()]).toEqual([undefined, image, [image]])
		await lib.booth.addDetails({ itemId: "9", details: { ...details, tags: ["夏"] } })
		expect([lib.booth.item("9"), lib.products.get(id).sourceTags]).toEqual([undefined, ["夏"]])
		await lib.releases.delete(releaseId)
		expect(lib.booth.item("9")).toMatchObject({ thumbnail: image, details: expect.stringContaining("夏") })
		expect(thumbnails()).toEqual([image])
	})
	it("除外した商品を登録すると、除外を取り消す", async () => {
		const file = await download("a.zip")
		await lib.booth.ignore("9")
		register(file.hash)
		expect([lib.booth.item("9"), lib.booth.isIgnored("9")]).toEqual([undefined, false])
	})
	it("未整理のファイルをすべて削除すると、商品の情報も残さない", async () => {
		const a = await download("a.zip")
		const b = await download("bb.zip")
		await lib.booth.addDetails({ itemId: "9", details, thumbnail: pixel })
		await lib.files.delete(a.hash)
		expect(lib.booth.item("9")).toBeDefined()
		await lib.files.delete(b.hash)
		expect(lib.booth.item("9")).toBeUndefined()
		expect(lib.products.list()).toEqual([])
	})
	it("商品ページに、保存の状態と最新のバージョンを返す", async () => {
		expect(lib.booth.state("9")).toBeNull()
		const file = await download("a.zip")
		expect(lib.booth.state("9")).toEqual({ state: "unsorted" })
		const { id, releaseId: release } = register(file.hash, { label: "v2", version: "2.0.0" })
		expect(lib.booth.state("9")).toBeNull()
		await lib.releases.finalize(release)
		expect(lib.booth.state("9")).toEqual({ state: "saved", label: "v2" })
		await lib.releases.finalize(draft([file.hash], { productId: id, label: "v1.5", version: "1.5.0" }))
		expect(lib.booth.state("9")).toEqual({ state: "saved", label: "v2" })
		expect(lib.products.list()[0]!.latestLabel).toBe("v2")
		lib.products.trash(id, true)
		expect(lib.booth.state("9")).toBeNull()
	})
	it("配布インデックスで受け取った商品は、最新のバージョンを保存済みとする", () => {
		const id = lib.products.create({ name: "衣装", kind: "indexed", boothItemId: "12" })
		lib.run(
			"INSERT INTO indexes (package_id, product_id, url, public_key, name, author) VALUES ('com.shop.a', ?, 'https://a.example/i.json', 'k', '衣装', '店')",
			id,
		)
		for (const version of ["1.10.0", "1.9.0"])
			lib.run(
				"INSERT INTO index_releases (package_id, version, manifest, files) VALUES ('com.shop.a', ?, '{}', '[]')",
				version,
			)
		expect(lib.booth.state("12")).toEqual({ state: "saved", label: "1.10.0" })
	})
	it("R-18 の区分は初回だけ反映する", async () => {
		const file = await download("a.zip")
		await lib.booth.addDetails({ itemId: "9", details: { ...details, adult: true } })
		expect(lib.files.inbox()[0]!.suggestion.booth?.adult).toBe(true)
		const { id } = register(file.hash)
		expect(lib.products.get(id).adult).toBe(true)
		lib.products.patch(id, { adult: false })
		await lib.booth.addDetails({ itemId: "9", details: { ...details, adult: true } })
		expect(lib.products.get(id).adult).toBe(false)
	})
	it("登録時に入力した分類を BOOTH の情報より優先する", async () => {
		const file = await download("a.zip")
		await lib.booth.addDetails({ itemId: "9", details: { ...details, adult: true } })
		const { id } = register(file.hash, {
			product: {
				name: product.name,
				boothItemId: product.itemId,
				categoryId: categoryOf("装飾品"),
				tags: ["夏"],
				adult: false,
				note: "メモ",
			},
		})
		expect(lib.products.get(id)).toMatchObject({
			categoryId: categoryOf("装飾品"),
			tags: ["夏"],
			adult: false,
			note: "メモ",
			sourceTags: details.tags,
		})
	})
	it("対応アバターのない種類では推定せず、設定済みの値も無効として扱う", async () => {
		const file = await download("sailor_Shinano_v1.0.zip")
		await lib.booth.addDetails({ itemId: "9", details: { ...details, category: "3Dキャラクター" } })
		expect(lib.files.inbox()[0]!.suggestion).toMatchObject({ avatars: [], packageName: "本体" })
		const { id } = register(file.hash, { avatars: ["しなの"] })
		expect(lib.products.list()[0]!.avatars).toEqual([])
		lib.products.patch(id, { categoryId: categoryOf("衣装") })
		expect(lib.products.list()[0]!.avatars).toEqual(["しなの"])
		lib.labels.setAvatarScope(categoryOf("衣装"), "self")
		expect(lib.products.list()[0]!.avatars).toEqual([])
		lib.labels.setAvatarScope(categoryOf("衣装"), "none")
		expect(lib.products.list()[0]!.avatars).toEqual(["しなの"])
		expect(lib.labels.list("categories").find((c) => c.name === "アバター")?.avatarScope).toBe("self")
	})
	it("選択できない商品と同じ BOOTH の商品は候補にせず、登録時に理由を示す", async () => {
		const first = await download("a.zip")
		const { id } = register(first.hash)
		lib.run("UPDATE products SET deleted_at = ? WHERE id = ?", new Date().toISOString(), id)
		const second = await download("b.zip")
		expect(lib.files.inbox().find((f) => f.hash === second.hash)!.suggestion).toMatchObject({
			productId: null,
			booth: null,
		})
		expect(() => register(second.hash)).toThrow("ゴミ箱")
	})
	it("配布インデックスの商品と、パッケージのある商品は除外しない", async () => {
		lib.products.create({ name: "購読", kind: "indexed", boothItemId: "77" })
		await expect(lib.booth.ignore("77")).rejects.toThrow("除外不可")
		const file = await download("a.zip")
		register(file.hash)
		await expect(lib.booth.ignore("9")).rejects.toThrow("除外不可")
	})
	it("対応アバターのない種類では、パッケージの説明に対応アバターを書かない", async () => {
		const file = await download("a.zip")
		const { id, releaseId } = register(file.hash, { avatars: ["しなの"] })
		const pkg = lib.packages.get(lib.releases.get(releaseId).packageId)
		expect(lib.builder.manifest(lib.releases.get(releaseId), pkg).description).toContain("しなの")
		lib.products.patch(id, { categoryId: categoryOf("アバター") })
		expect(lib.builder.manifest(lib.releases.get(releaseId), pkg).description).not.toContain("しなの")
	})
	it("最後のリリースを削除しても、利用者が編集した商品は残す", async () => {
		const file = await download("a.zip")
		const { id, releaseId } = register(file.hash, {
			product: { name: product.name, boothItemId: product.itemId, tags: ["夏"] },
		})
		await lib.releases.delete(releaseId)
		expect(lib.products.get(id).tags).toEqual(["夏"])
	})
	it("未登録の商品は保存しない", async () => {
		expect(await lib.booth.addDetails({ itemId: "77", details })).toEqual([])
		expect([lib.booth.item("77"), lib.products.list()]).toEqual([undefined, []])
	})
})

describe("リリース", () => {
	it("GUID を保って組み立て、複数の ZIP を1つにまとめる", async () => {
		const main = await add("main.zip", await zip({ "main.unitypackage": await outfit() }))
		const materials = await add(
			"materials.unitypackage",
			await unityPackage({ "Assets/Shop": null, "Assets/Shop/m.mat": "mat" }),
		)
		const id = draft([main, materials], { deps: { "jp.lilxyzw.liltoon": ">=1.0.0" }, avatars: ["しなの"] })
		await lib.releases.finalize(id)
		const files = await contents(id)
		expect(Object.keys(files).sort()).toEqual([
			"Shop.meta",
			"Shop/cloth.png",
			"Shop/cloth.png.meta",
			"Shop/m.mat",
			"Shop/m.mat.meta",
			"package.json",
		])
		expect(files["Shop/cloth.png.meta"]).toContain(guidOf("Assets/Shop/cloth.png"))
		expect(JSON.parse(files["package.json"]!)).toMatchObject({
			version: "1.0.0",
			displayName: "ショップ | 衣装A",
			vpmDependencies: { "jp.lilxyzw.liltoon": ">=1.0.0" },
		})
	})
	it("組み立ての進捗と処理中のファイル名を返す", async () => {
		const progress = new ProgressLog()
		const hash = await add("a.zip", await zip({ "a.unitypackage": await outfit() }))
		await buildPackage(lib.store, "test", { name: "a.b", version: "1.0.0" }, [{ hash, name: "a.zip" }], progress)
		const first = progress.read(0)
		expect(first.percent).toBe(100)
		expect(first.lines).toEqual(
			expect.arrayContaining(["# a.zip", "# a.unitypackage", "Assets/Shop/cloth.png", "Shop/cloth.png"]),
		)
		expect(progress.read(first.seq).lines).toEqual([])
		expect(progress.read(first.seq - 1).lines).toHaveLength(1)
	})
	it("確定後は進捗を残さない", async () => {
		const id = draft([await add("a.unitypackage", await outfit())])
		await lib.releases.finalize(id)
		expect(lib.releases.progress.size).toBe(0)
	})
	it("ZIP の中の、選んだ unitypackage だけを使う", async () => {
		const hash = await add(
			"a.zip",
			await zip({
				"a.unitypackage": await unityPackage({ "Assets/a.png": "a" }),
				"b.unitypackage": await unityPackage({ "Assets/b.png": "b" }),
			}),
		)
		const id = draft([], { files: [{ hash, kind: "unity", entries: ["b.unitypackage"] }] })
		await lib.releases.finalize(id)
		expect(Object.keys(await contents(id)).sort()).toEqual(["b.png", "b.png.meta", "package.json"])
	})
	it("作り直しても同じハッシュになる", async () => {
		const id = draft([await add("a.unitypackage", await outfit())])
		await lib.releases.finalize(id)
		const before = lib.releases.get(id).builtSha256
		rmSync(lib.store.builtPath(id))
		await lib.builder.packageFile(id)
		expect(lib.releases.get(id).builtSha256).toBe(before)
	})
	it.each([
		["スクリプト", { "Assets/Shop/a.cs": "class A {}" }, "プログラム"],
		[
			"asmdef の対象外のスクリプト",
			{ "Assets/Shop/Editor/a.asmdef": '{"name":"a"}', "Assets/Shop/b.cs": "" },
			"asmdef",
		],
		["壊れた asmdef", { "Assets/Shop/a.asmdef": "{", "Assets/Shop/a.cs": "" }, "asmdef"],
		[
			"名前の重複する asmdef",
			{
				"Assets/Shop/a/a.asmdef": '{"name":"a"}',
				"Assets/Shop/b/b.asmdef": '{"name":"A"}',
				"Assets/Shop/a/a.cs": "",
			},
			"重複",
		],
		[
			"自身の場所を直接指定するスクリプト",
			{ "Assets/Shop/a.asmdef": '{"name":"a"}', "Assets/Shop/a.cs": 'Load("Assets/Shop/cloth.png")' },
			"配置が前提",
		],
		[
			"自身の場所を連結で指定するスクリプト",
			{ "Assets/Shop/a.asmdef": '{"name":"a"}', "Assets/Shop/a.cs": 'Application.dataPath + "/Shop/cloth.png"' },
			"配置が前提",
		],
		[
			"自身の場所を直接指定する DLL",
			{ "Assets/Shop/a.dll": Buffer.from("xAssets/Shop/cloth.png", "utf16le").toString("latin1") },
			"配置が前提",
		],
		[
			"直下に必須のフォルダ",
			{ "Assets/Shop/a.asmdef": '{"name":"a"}', "Assets/Shop/a.cs": "", "Assets/StreamingAssets/a.txt": "a" },
			"直下",
		],
		["Assets 前提のシェーダー", { "Assets/Shop/a.shader": '#include "Assets/Shop/a.cginc"' }, "シェーダー"],
		["Assets 以外のファイル", { "Packages/x/a.png": "x" }, "Assets 以外"],
	])("%s を含むものは ALCOM に出さない", async (_title, files, reason) => {
		const id = draft([await add("a.unitypackage", await outfit(files as Record<string, string>))])
		await expect(lib.releases.finalize(id)).rejects.toThrow(reason)
		expect(lib.releases.get(id).state).toBe("draft")
		await lib.releases.finalize(id, true)
		lib.products.patch(lib.products.list()[0]!.id, { published: true })
		expect(manualEntries(lib)).toHaveLength(0)
	})
	it("配置に依存しないスクリプトは ALCOM に出す", async () => {
		const id = draft([
			await add(
				"a.unitypackage",
				await outfit({
					"Assets/Shop/a.asmdef": '\uFEFF{"name":"shop"}',
					"Assets/Shop/Editor/a.cs":
						'// "Assets/Shop/x"\n[MenuItem("Shop/Open")] class A { string save = "Assets/"; string other = "Assets/Other/x"; }',
					"Assets/Shop/Tests/t.asmdef": '{"name":"shop.tests"}',
					"Assets/Shop/Tests/t.cs": 'Load("Assets/Shop/cloth.png")',
				}),
			),
		])
		await lib.releases.finalize(id)
		expect(lib.releases.get(id)).toMatchObject({
			state: "finalized",
			builtError: null,
			builtSha256: expect.any(String),
		})
	})
	it("連携不可のリリースを再判定する", async () => {
		const id = draft([
			await add(
				"a.unitypackage",
				await outfit({ "Assets/Shop/a.asmdef": '{"name":"shop"}', "Assets/Shop/a.cs": "" }),
			),
		])
		await lib.releases.finalize(id)
		await expect(lib.builder.recheck(id)).rejects.toThrow("Packages 導入不可")
		const db = new DatabaseSync(join(lib.dataDir, "library.sqlite"))
		db.prepare("UPDATE releases SET built_sha256 = NULL, built_error = 'プログラム'").run()
		db.close()
		rmSync(lib.store.builtPath(id), { force: true })
		expect(await lib.builder.recheck(id)).toEqual({ error: null })
		lib.products.patch(lib.products.list()[0]!.id, { published: true })
		expect(manualEntries(lib)).toHaveLength(1)
	})
	it("同じ GUID で中身が違えば止める", async () => {
		const guids = { "Assets/a.png": guidOf("same") }
		const a = await add("a.unitypackage", await unityPackage({ "Assets/a.png": "1" }, guids))
		const b = await add("b.unitypackage", await unityPackage({ "Assets/a.png": "2" }, guids))
		await expect(lib.releases.finalize(draft([a, b]))).rejects.toThrow("同一 GUID")
	})
	it("大文字と小文字だけが違うパスの衝突を止める", async () => {
		const a = await add("a.unitypackage", await unityPackage({ "Assets/a.png": "1" }))
		const b = await add("b.unitypackage", await unityPackage({ "Assets/A.png": "2" }))
		await expect(lib.releases.finalize(draft([a, b]))).rejects.toThrow("同一の配置先")
	})
	it("バージョンの重複と不正な表記を拒否し、古い番号は警告する", async () => {
		const hash = await add("a.unitypackage", await outfit())
		await lib.releases.finalize(draft([hash], { version: "2.0.0" }))
		const productId = lib.products.list()[0]!.id
		await expect(lib.releases.finalize(draft([hash], { productId, version: "2.0.0" }))).rejects.toThrow(
			"すでに存在します",
		)
		await expect(lib.releases.finalize(draft([hash], { productId, version: "2.0" }))).rejects.toThrow("1.2.0 の形")
		expect((await lib.releases.finalize(draft([hash], { productId, version: "1.0.0" }))).warnings).toHaveLength(1)
	})
	it("下書きと、公開していない商品は ALCOM に出ない", async () => {
		const id = draft([await add("a.unitypackage", await outfit())])
		const productId = lib.products.list()[0]!.id
		lib.products.patch(productId, { published: true })
		expect(manualEntries(lib)).toHaveLength(0)
		await lib.releases.finalize(id)
		expect(manualEntries(lib)).toHaveLength(1)
		lib.products.patch(productId, { published: false })
		expect(manualEntries(lib)).toHaveLength(0)
	})
	it("確定済みは編集できず、改訂でバージョンが上がる", async () => {
		const id = draft([await add("a.unitypackage", await outfit())])
		await lib.releases.finalize(id)
		expect(() => draft([], { releaseId: id, productId: lib.products.list()[0]!.id })).toThrow("改訂")
		expect(lib.releases.get(lib.releases.revise(id))).toMatchObject({
			version: "1.0.1",
			revision: 1,
			state: "draft",
		})
	})
	it("VPM 形式の ZIP は、名前とバージョンを保ってそのまま出す", async () => {
		const hash = await add(
			"p.zip",
			await zip({ "package.json": JSON.stringify({ name: "com.shop.avatar", version: "1.0.0" }) }),
		)
		const id = draft([hash])
		await lib.releases.finalize(id)
		lib.products.patch(lib.products.list()[0]!.id, { published: true })
		expect(manualEntries(lib)[0]!.manifest.name).toBe("com.shop.avatar")
		expect(lib.releases.get(id).builtSha256).toBe(hash)
	})
	it("同じ Materials を共有パッケージに分ける", async () => {
		const materials = await add("Materials_1.0.unitypackage", await unityPackage({ "Assets/Shop/m.mat": "mat" }))
		await lib.releases.finalize(
			draft([await add("a.unitypackage", await unityPackage({ "Assets/a.png": "a" })), materials], {
				packageName: "A版",
			}),
		)
		const productId = lib.products.list()[0]!.id
		const b = draft([await add("b.unitypackage", await unityPackage({ "Assets/b.png": "b" })), materials], {
			productId,
			packageName: "B版",
		})
		await lib.releases.finalize(b)
		expect(lib.sharing.candidates(b)).toMatchObject([{ hash: materials, packages: ["A版"] }])
		await lib.sharing.share(materials)
		lib.products.patch(productId, { published: true })
		const packages = lib.packages.list(productId)
		const shared = packages.find((p) => p.shared)!
		expect(packages).toHaveLength(3)
		for (const pkg of packages.filter((p) => !p.shared)) {
			expect(pkg.releases[0]).toMatchObject({ version: "1.0.1", deps: { [shared.vpmName]: ">=1.0.0" } })
			expect(Object.keys(await contents(pkg.releases[0]!.id))).not.toContain("Shop/m.mat")
		}
		expect(manualEntries(lib).map((r) => r.manifest.name)).toContain(shared.vpmName)
		const [sharedRelease] = shared.releases
		await lib.releases.delete(sharedRelease!.id)
		await expect(lib.releases.delete(sharedRelease!.id)).rejects.toThrow("共有パッケージを使用")
		expect(lib.packages.get(shared.id).releases).toHaveLength(1)
	})
})

describe("整理", () => {
	it("完全に消すと、ほかで使わないファイルだけが消える", async () => {
		const both = await add("both.unitypackage", await outfit())
		const only = await add("only.unitypackage", await unityPackage({ "Assets/o.png": "o" }))
		await lib.releases.finalize(draft([both, only]))
		const first = lib.products.list()[0]!.id
		draft([both], { product: { name: "衣装B" } })
		await expect(lib.products.purge(first)).rejects.toThrow("ゴミ箱")
		lib.products.trash(first, true)
		await lib.products.purge(first)
		expect([lib.store.has(both), lib.store.has(only)]).toEqual([true, false])
	})
	it("下書きをやめると、ファイルは未整理に戻り、空の商品は残らない", async () => {
		const id = draft([await add("a.unitypackage", await outfit())])
		expect(lib.files.inbox()).toHaveLength(0)
		await lib.releases.delete(id)
		expect([lib.files.inbox().length, lib.products.list().length]).toEqual([1, 0])
	})
	it("フォルダを自分の中に移せない", () => {
		expect(lib.folders.list()).toEqual([{ id: FAVORITES, name: "お気に入り", parentId: null, icon: "star" }])
		lib.folders.save({ id: FAVORITES, name: "お気に入り", parentId: null, icon: "heart" })
		expect(lib.folders.list()[0]!.icon).toBe("heart")
		expect(() => lib.folders.save({ id: FAVORITES, name: "別名", parentId: null })).toThrow("変更不可")
		expect(() => lib.folders.delete(FAVORITES)).toThrow("削除不可")
		const a = lib.folders.save({ name: "A", parentId: null })
		const b = lib.folders.save({ name: "B", parentId: a })
		expect(() => lib.folders.save({ id: a, name: "A", parentId: b })).toThrow("自身の内部")
	})
	it("ファイル名から、登録済みの商品の新しい版という候補を出す", async () => {
		await lib.releases.finalize(draft([await add("Outfit_1.0.unitypackage", await outfit())]))
		await add("Outfit_1.1.unitypackage", await outfit({ "Assets/Shop/n.png": "n" }))
		const product = lib.products.list()[0]!
		expect(lib.files.inbox()[0]!.suggestion).toMatchObject({
			productId: product.id,
			packageId: lib.packages.list(product.id)[0]!.id,
			version: "1.1.0",
			name: "衣装A",
		})
	})
	it("バックアップを作る", async () => {
		await lib.backup()
		await lib.backup()
		expect(readdirSync(join(lib.dataDir, "backups"))).toHaveLength(1)
	})
})

describe("拡張との連携", () => {
	const product = { itemId: "10", name: "衣装", shop: "ショップ" }
	const library = (...files: [string, string][]) => ({
		products: [{ ...product, files: files.map(([fileId, name]) => ({ fileId, name })) }],
	})

	it("BOOTH の閲覧と確認日時の記録では、素材の変更番号を進めない", async () => {
		const id = boothProduct("10", "衣装")
		const before = lib.revisions()
		lib.booth.seeLibrary(library(["1", "a.zip"]))
		lib.products.markChecked(id)
		lib.setSetting("inspecting:x", "1")
		expect(lib.revisions()).toEqual(before)
		lib.products.patch(id, { note: "メモ" })
		lib.setSetting("blurAdult", "0")
		expect(lib.revisions()).toEqual({ ...before, library: before.library + 1, settings: before.settings + 1 })
		lib.setSetting("sellerPage", "0")
		expect(lib.revisions()).toMatchObject({ settings: before.settings + 2, seller: before.seller + 1 })
	})
	it("取得済み、未取得、前回なかったファイルを区別する", async () => {
		expect(lib.booth.seeLibrary(library(["1", "a.zip"]))).toEqual({ 1: "missing" })
		const path = join(lib.dataDir, "a.zip")
		writeFileSync(path, await zip({ "a.txt": "a" }))
		await lib.booth.import(path, "1", product)
		expect(lib.booth.seeLibrary(library(["1", "a.zip"], ["2", "b.zip"]))).toEqual({ 1: "owned", 2: "new" })
		expect(lib.products.list()).toEqual([])
		expect(lib.files.inbox()[0]!.suggestion).toMatchObject({
			productId: null,
			name: "衣装",
			booth: { itemId: "10" },
		})
	})
	it("除外した商品は取り込まない", async () => {
		boothProduct(product.itemId, product.name)
		await lib.booth.ignore(product.itemId)
		expect(lib.products.list()).toEqual([])
		const path = join(lib.dataDir, "a.zip")
		writeFileSync(path, "x")
		expect(await lib.booth.import(path, "1", product)).toBeNull()
		expect(lib.booth.excluded()).toEqual([{ itemId: product.itemId, name: product.name, shop: expect.any(String) }])
		await lib.booth.include(product.itemId)
		expect(lib.booth.excluded()).toEqual([])
		expect(await lib.booth.import(path, "1", product)).not.toBeNull()
	})
	it("ペアリングは正しいコードだけを、5回まで受け付ける", () => {
		const origin = "chrome-extension://a"
		const { code } = lib.access.startPairing()
		const token = lib.access.finishPairing(code, origin)
		expect([
			lib.access.checkExtension(origin, token),
			lib.access.checkExtension("chrome-extension://b", token),
			lib.access.checkExtension(origin, "x"),
		]).toEqual([true, false, false])
		expect(() => lib.access.finishPairing(code, origin)).toThrow("受付時間")
		const second = lib.access.startPairing().code
		const wrong = second === "000000" ? "000001" : "000000"
		for (let i = 0; i < 5; i++) expect(() => lib.access.finishPairing(wrong, origin)).toThrow("一致しません")
		expect(() => lib.access.finishPairing(second, origin)).toThrow("上限")
	})
})

it("作業ファイルを書き込めないときに、応答なしにならない", async () => {
	const source = stream(await unityPackage({ "Assets/a.png": "a", "Assets/b.png": "b" }))
	await expect(extractAssets(source, join(tempDir(), "none"), "0")).rejects.toThrow("書き込みに失敗")
})

describe("セット", () => {
	it("商品とバージョンの組み合わせを保存し、重複とゴミ箱の商品を除く", () => {
		const a = lib.products.create({ name: "架空の素体", shop: "店" })
		const b = lib.products.create({ name: "架空の衣装", shop: "店" })
		const id = lib.sets.create("架空のコーデ", [{ productId: a, releaseId: null, entries: [] }])
		expect(
			lib.sets.add(id, [
				{ productId: a, releaseId: null, entries: [] },
				{ productId: b, releaseId: "r1", entries: ["Outfit"] },
			]),
		).toBe(1)
		expect(lib.sets.get(id)).toMatchObject({
			name: "架空のコーデ",
			count: 2,
			items: [
				{ productId: a, releaseId: null },
				{ productId: b, releaseId: "r1", entries: ["Outfit"] },
			],
		})
		lib.sets.pin(id, b, null)
		expect(lib.sets.get(id).items[1]).toEqual({ productId: b, releaseId: null, entries: [] })
		lib.run("UPDATE products SET deleted_at = '2026-01-01' WHERE id = ?", b)
		expect(lib.sets.list()).toEqual([{ id, name: "架空のコーデ", count: 1 }])
		lib.sets.update(id, { name: "改名", note: "撮影用" })
		expect(lib.sets.get(id)).toMatchObject({ name: "改名", note: "撮影用", count: 1 })
		lib.sets.remove(id, a)
		expect(lib.sets.get(id).items).toEqual([])
		lib.sets.delete(id)
		expect(() => lib.sets.get(id)).toThrow("見つかりません")
		expect(() => lib.sets.add(id, [])).toThrow("見つかりません")
	})
})

import { createHash } from "node:crypto"
import { mkdirSync, rmSync, writeFileSync } from "node:fs"
import { dirname, join } from "node:path"
import { afterEach, beforeEach, describe, expect, it } from "vitest"
import { Delivery } from "../server/lib/delivery"
import { Indexes } from "../server/lib/indexes"
import { Library } from "../server/lib/library"
import { migrate, separate, sourceOf } from "../server/lib/migration"
import { Projects } from "../server/lib/projects"
import { createKey, seal } from "../server/lib/signing"
import { Subscriptions } from "../server/lib/subscriptions"
import { guidOf, stream, tempDir, unityPackage, zip } from "./fixtures"

const NAME = "com.shop.outfit"
const URL_ = "https://shop.example/outfit/standard/index.json"
const key = createKey()
const sha = (data: Buffer) => createHash("sha256").update(data).digest("hex")

let lib: Library
let indexes: Indexes
let subscriptions: Subscriptions
let delivery: Delivery
let remote: string
let outfit: Buffer

const publish = (
	versions: Record<string, string>,
	details: object = { category: "3D衣装", tags: ["冬服"], avatars: ["しなの"] },
) => {
	remote = seal(
		{
			type: "avatance-index",
			schemaVersion: 1,
			packageId: NAME,
			indexUrl: URL_,
			sequence: Date.now(),
			issuedAt: "2026-01-01T00:00:00.000Z",
			name: "衣装 通常版",
			author: "作者",
			details: { adult: false, ...details },
			versions: Object.entries(versions).map(([version, sha256], i) => ({
				version,
				description: "",
				unity: "2022.3",
				dependencies: {},
				files: [{ url: `https://booth.pm/downloadables/${i + 1}`, filename: "outfit.zip", sha256 }],
			})),
		} as never,
		key.secret,
	)
}
const receive = () =>
	subscriptions.receive(
		JSON.stringify({
			type: "avatance",
			schemaVersion: 1,
			packageId: NAME,
			name: "衣装 通常版",
			author: "作者",
			indexUrl: URL_,
			publicKey: key.publicKey,
		}),
	)
async function register(
	name: string,
	data: Buffer,
	input: object = { product: { name: "冬の衣装", shop: "ショップA" } },
	version = "1.0.0",
) {
	const file = await lib.files.importStream(stream(data), name)
	const id = lib.releases.saveDraft({
		label: "",
		version,
		files: [{ hash: file.hash, kind: "unity" }],
		...input,
	} as never)
	await lib.releases.finalize(id)
	return lib.packages.get(lib.releases.get(id).packageId)
}
const versions = (name: string) =>
	delivery.vpm.index("http://x").packages[name]?.versions as Record<string, Record<string, unknown>> | undefined

beforeEach(async () => {
	lib = new Library(tempDir())
	indexes = new Indexes(lib, async () => remote)
	subscriptions = new Subscriptions(lib, indexes)
	delivery = new Delivery(lib, indexes, () => {}, 200)
	outfit = await zip({ "a.unitypackage": await unityPackage({ "Assets/a.png": "a", "Assets/b.png": "b" }) })
	publish({ "1.0.0": sha(outfit) })
})
afterEach(() => {
	lib.close()
	rmSync(lib.dataDir, { recursive: true, force: true })
})

describe("移行元の候補", () => {
	it("同じファイルを持つ商品を先頭に表示する", async () => {
		await register("b.zip", await zip({ "b.unitypackage": await unityPackage({ "Assets/z.png": "z" }) }), {
			product: { name: "あ" },
		})
		const same = await register("a.zip", outfit)
		receive()
		expect((await subscriptions.check(NAME)).sources).toMatchObject([
			{ packageId: same.id, name: "冬の衣装", reason: "file" },
			{ name: "あ", reason: null },
		])
	})
	it("一致しない場合も、商品番号が同じものを区別する", async () => {
		const id = lib.products.create({ name: "冬の衣装", shop: "ショップA" })
		lib.run("UPDATE products SET booth_item_id = '10' WHERE id = ?", id)
		await register("b.zip", await zip({ "b.unitypackage": await unityPackage({ "Assets/z.png": "z" }) }), {
			productId: id,
		})
		publish({ "1.0.0": sha(outfit) }, { itemId: "10", category: "", tags: [], avatars: [] })
		receive()
		expect((await subscriptions.check(NAME)).sources).toMatchObject([{ reason: "item" }])
	})
})

describe("移行", () => {
	it("情報を引き継ぎ、旧商品を一覧から除外する", async () => {
		const old = await register("a.zip", outfit, {
			product: { name: "冬の衣装", shop: "ショップA", url: "https://example.booth.pm/items/10" },
			avatars: ["マヌカ"],
		})
		const folderId = lib.folders.save({ name: "衣装", parentId: null })
		const categoryId =
			lib.labels.list("categories").find((c) => c.name === "髪")?.id ?? lib.labels.list("categories")[1]!.id
		lib.products.patch(old.productId, {
			folderId,
			categoryId,
			note: "記録",
			tags: ["気に入り"],
			adult: true,
			published: true,
		})
		await lib.thumbnails.set(old.productId, `data:image/png;base64,${Buffer.from("image").toString("base64")}`)
		receive()
		const id = await subscriptions.accept(NAME, old.id)
		const products = lib.products.list()
		expect(products).toMatchObject([
			{
				id,
				kind: "indexed",
				name: "衣装 通常版",
				shop: "ショップA",
				url: "https://example.booth.pm/items/10",
				folderId,
				categoryId,
				note: "記録",
				tags: ["気に入り"],
				adult: true,
			},
		])
		expect(products[0]!.avatars.sort()).toEqual(["しなの", "マヌカ"].sort())
		expect(products[0]!.thumbnail).toBeTruthy()
		expect(products[0]!.thumbnail).not.toBe(lib.products.get(old.productId).thumbnail)
		expect(sourceOf(lib, id)).toMatchObject({ packageId: old.id, name: "冬の衣装" })
		expect(lib.files.inbox()).toEqual([])
	})
	it("旧パッケージを候補から外し、復元用のファイルは残す", async () => {
		const old = await register("a.zip", outfit)
		lib.products.patch(old.productId, { published: true })
		receive()
		await subscriptions.accept(NAME, old.id)
		expect(versions(old.vpmName)!["1.0.0"]).toMatchObject({ "vrc-get": { yanked: true } })
		expect(versions(NAME)!["1.0.0"]).toMatchObject({ legacyPackages: [old.vpmName] })
		expect(delivery.vpm.overview().packages.map((p) => p.id)).toEqual([NAME])
		expect(await delivery.request(old.vpmName, "1.0.0")).toBeTruthy()
		expect(await delivery.request(NAME, "1.0.0")).toBeTruthy()
	})
	it("パッケージ ID が同じ場合は移行を必須とし、公開中のバージョンを優先する", async () => {
		const vpm = (version: string) =>
			zip({
				"package.json": JSON.stringify({ name: NAME, version, displayName: "衣装" }),
				"Runtime/a.txt": version,
			})
		const [first, second] = [await vpm("0.9.0"), await vpm("1.0.0")]
		const old = await register("a-0.9.zip", first, undefined, "0.9.0")
		await register("a-1.0.zip", second, { productId: old.productId })
		lib.products.patch(old.productId, { published: true })
		publish({ "1.0.0": sha(second) })
		receive()
		expect((await subscriptions.check(NAME)).sources).toMatchObject([{ reason: "id" }])
		await expect(subscriptions.accept(NAME)).rejects.toThrow("移行が必要")
		const id = await subscriptions.accept(NAME, old.id)
		expect(versions(NAME)).toMatchObject({
			"0.9.0": { "vrc-get": { yanked: true } },
			"1.0.0": { url: `http://x/vpm/${NAME}/1.0.0.zip` },
		})
		expect(versions(NAME)!["1.0.0"]).not.toHaveProperty("vrc-get")
		expect(versions(NAME)!["1.0.0"]).not.toHaveProperty("legacyPackages")
		expect(() => separate(lib, id)).toThrow("解除は不可能")
		expect(
			subscriptions.receive(
				JSON.stringify({
					type: "avatance",
					schemaVersion: 1,
					packageId: NAME,
					name: "衣装",
					author: "",
					indexUrl: URL_,
					publicKey: createKey().publicKey,
				}),
			).registered,
		).toBe(false)
		expect(subscriptions.list()[0]!.conflict).toBeNull()
	})
	it("未移行のパッケージがある商品は、一覧に残す", async () => {
		const old = await register("a.zip", outfit, { product: { name: "冬の衣装" }, packageName: "しなの版" })
		await register("b.zip", await zip({ "b.unitypackage": await unityPackage({ "Assets/z.png": "z" }) }), {
			productId: old.productId,
			packageName: "マヌカ版",
		})
		receive()
		const id = await subscriptions.accept(NAME, old.id)
		expect(
			lib.products
				.list()
				.map((p) => p.id)
				.sort(),
		).toEqual([id, old.productId].sort())
		expect(lib.packages.list(old.productId).map((p) => p.migratedTo)).toEqual([id, null])
		await register("c.zip", await zip({ "c.unitypackage": await unityPackage({ "Assets/y.png": "y" }) }), {
			productId: old.productId,
			packageName: "しなの版",
		})
		expect(lib.packages.get(old.id).releases).toHaveLength(1)
	})
	it("別の商品として登録し、後から移行元を指定できる", async () => {
		const old = await register("a.zip", outfit)
		lib.products.patch(old.productId, { note: "記録" })
		receive()
		const id = await subscriptions.accept(NAME)
		expect(lib.products.list()).toHaveLength(2)
		migrate(lib, old.id, id)
		expect(lib.products.list().map((p) => p.id)).toEqual([id])
		expect(() => migrate(lib, old.id, id)).toThrow("不可能")
		separate(lib, id)
		expect(lib.products.list()).toHaveLength(2)
		migrate(lib, old.id, id)
		expect(lib.products.get(id).note).toBe("記録")
	})
	it("移行先を除外すると、旧商品が一覧に戻る", async () => {
		const old = await register("a.zip", outfit)
		receive()
		await subscriptions.accept(NAME, old.id)
		await indexes.remove(NAME)
		expect(lib.products.list().map((p) => p.id)).toEqual([old.productId])
		expect(lib.store.has(sha(outfit))).toBe(true)
	})
})

it("旧パッケージを導入済みのプロジェクトを、移行先に表示する", async () => {
	const dir = tempDir()
	const write = (path: string, body: string) => {
		mkdirSync(dirname(join(dir, path)), { recursive: true })
		writeFileSync(join(dir, path), body)
	}
	for (const [name, body] of [
		["a", "a"],
		["b", "b"],
	] as const) {
		write(`P/Assets/${name}.png`, body)
		write(`P/Assets/${name}.png.meta`, `fileFormatVersion: 2\nguid: ${guidOf(`Assets/${name}.png`)}\n`)
	}
	mkdirSync(join(dir, "P/ProjectSettings"), { recursive: true })
	const old = await register("a.zip", outfit)
	write(
		"P/Packages/vpm-manifest.json",
		JSON.stringify({ dependencies: {}, locked: { [NAME]: { version: "1.0.0" } } }),
	)
	write(`P/Packages/${NAME}/package.json`, JSON.stringify({ name: NAME, version: "1.0.0" }))
	const projects = new Projects(lib, join(dir, "alcom"), async () => [])
	const project = await projects.add(join(dir, "P"))
	receive()
	const id = await subscriptions.accept(NAME, old.id)
	await projects.start(project)
	expect(await projects.uses(id)).toMatchObject([
		{ place: "assets", migrated: false },
		{ place: "packages", migrated: false },
	])
	expect((await projects.detail(project)).items.filter((i) => i.duplicate)).toHaveLength(2)
	rmSync(dir, { recursive: true, force: true })
})

import { createHash } from "node:crypto"
import { rmSync } from "node:fs"
import type { IndexPayload } from "@avatance/shared"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { ZipReader } from "../server/lib/archive"
import { assemblePackage } from "../server/lib/build"
import { Delivery } from "../server/lib/delivery"
import { Indexes } from "../server/lib/indexes"
import { Library } from "../server/lib/library"
import { createKey, seal } from "../server/lib/signing"
import { Subscriptions } from "../server/lib/subscriptions"
import { guidOf, stream, tempDir, unityPackage, zip } from "./fixtures"

const NAME = "com.shop.outfit"
const URL_ = "https://shop.example/outfit/standard/index.json"
const sha = (data: Buffer) => createHash("sha256").update(data).digest("hex")
const key = createKey()
const evil = createKey()

let lib: Library
let indexes: Indexes
let subscriptions: Subscriptions
let delivery: Delivery
let opened: string[]
let remote: Record<string, string>
let main: Buffer
let materials: Buffer

const payload = (versions: Record<string, string[]>, change: Partial<IndexPayload> = {}): IndexPayload => ({
	type: "avatance-index",
	schemaVersion: 1,
	packageId: NAME,
	indexUrl: URL_,
	sequence: 10,
	issuedAt: "2026-01-01T00:00:00.000Z",
	name: "衣装",
	author: "作者",
	versions: Object.entries(versions).map(([version, hashes]) => ({
		version,
		description: "",
		unity: "2022.3",
		dependencies: {},
		files: hashes.map((sha256, i) => ({
			url: `https://booth.pm/downloadables/${i + 1}`,
			filename: `${i}.zip`,
			sha256,
		})),
	})),
	...change,
})
const publish = (value: IndexPayload, pair = key, url = value.indexUrl) => {
	remote[url] = seal(value, pair.secret)
}
const card = (change = {}) =>
	JSON.stringify({
		type: "avatance",
		schemaVersion: 1,
		packageId: NAME,
		name: "衣装",
		author: "作者",
		indexUrl: URL_,
		publicKey: key.publicKey,
		...change,
	})
const subscribe = async () => {
	subscriptions.receive(card())
	return subscriptions.accept(NAME)
}
const refresh = async () => {
	await indexes.refreshAll()
	return indexes.list()[0]!.error
}

beforeEach(async () => {
	lib = new Library(tempDir())
	remote = {}
	indexes = new Indexes(lib, async (url) => {
		if (!remote[url]) throw new Error("missing")
		return remote[url]
	})
	subscriptions = new Subscriptions(lib, indexes)
	opened = []
	delivery = new Delivery(lib, indexes, (url) => opened.push(url), 10_000)
	main = await zip({ "a.unitypackage": await unityPackage({ "Assets/a.png": "a", "Assets/same.mat": "old" }) })
	materials = await zip({ "m.unitypackage": await unityPackage({ "Assets/m.mat": "m", "Assets/same.mat": "new" }) })
	publish(payload({ "1.0.0": [sha(main), sha(materials)] }))
})
afterEach(() => {
	lib.close()
	rmSync(lib.dataDir, { recursive: true, force: true })
})

const tick = (ms = 10) => new Promise((resolve) => setTimeout(resolve, ms))
const receive = (data: Buffer, name: string) => lib.files.importStream(stream(data), name)

describe(".avatance の登録", () => {
	it("承認するまで登録しない", async () => {
		expect(subscriptions.receive(card())).toMatchObject({ registered: false })
		expect([indexes.list(), lib.products.list()]).toEqual([[], []])
		expect(subscriptions.list()).toMatchObject([
			{ packageId: NAME, host: "shop.example", before: null, conflict: null, item: null },
		])
		expect(await subscriptions.check(NAME)).toEqual({
			name: "衣装",
			author: "作者",
			versions: 1,
			latest: "1.0.0",
			sources: [],
		})
		await subscriptions.accept(NAME)
		expect(subscriptions.list()).toEqual([])
		expect(delivery.vpm.index("http://x").packages[NAME]!.versions["1.0.0"]).toMatchObject({
			url: `http://x/vpm/${NAME}/1.0.0.zip`,
		})
		expect(subscriptions.receive(card()).registered).toBe(true)
	})
	it("拡張から届いた商品の情報を引き継ぐ", async () => {
		const item = { itemId: "10", name: "冬の衣装", shop: "ショップA" }
		lib.booth.seen("99", "a.avatance", "f".repeat(64), item)
		subscriptions.receive(card(), item)
		expect(subscriptions.list()[0]!.item).toEqual({ name: "冬の衣装", shop: "ショップA" })
		const id = await subscriptions.accept(NAME)
		expect(lib.products.list()).toMatchObject([{ id, kind: "indexed", shop: "ショップA", boothItemId: "10" }])
	})
	it("取り消した場合は何も残さない", async () => {
		const item = { itemId: "10", name: "冬の衣装", shop: "ショップA" }
		lib.booth.seen("99", "a.avatance", "f".repeat(64), item)
		subscriptions.receive(card(), item)
		await subscriptions.decline(NAME)
		expect([subscriptions.list(), lib.products.list()]).toEqual([[], []])
	})
	it("署名を確認できない場合は登録しない", async () => {
		publish(payload({ "9.0.0": [sha(main)] }), evil)
		subscriptions.receive(card())
		await expect(subscriptions.accept(NAME)).rejects.toThrow("署名")
		expect([indexes.list(), lib.products.list()]).toEqual([[], []])
	})
	it("公開鍵の変更を、承認前に適用しない", async () => {
		const id = await subscribe()
		publish(payload({ "9.0.0": [sha(materials)] }), evil)
		subscriptions.receive(card({ publicKey: evil.publicKey }))
		const [offer] = subscriptions.list()
		expect(offer!.before!.fingerprint).not.toBe(offer!.fingerprint)
		expect(await refresh()).toContain("署名")
		expect(indexes.published().map((r) => r.version)).toEqual(["1.0.0"])
		expect(await subscriptions.accept(NAME)).toBe(id)
		expect(
			indexes
				.published()
				.filter((r) => !r.removed)
				.map((r) => r.version),
		).toEqual(["9.0.0"])
	})
	it("管理用の ID と、公式の名前を拒否する", async () => {
		for (const packageId of ["local.avatance.0a", "com.vrchat.base"]) {
			subscriptions.receive(card({ packageId }))
			await expect(subscriptions.accept(packageId)).rejects.toThrow(/不可/)
		}
	})
})

describe("更新", () => {
	beforeEach(subscribe)

	it("改ざん、巻き戻し、入れ替えを適用しない", async () => {
		const before = indexes.published()
		const cases: [string, () => void][] = [
			["署名", () => publish(payload({ "9.0.0": [sha(main)] }, { sequence: 99 }), evil)],
			[
				"署名",
				() => {
					remote[URL_] = remote[URL_]!.replace("1.0.0", "999.0.0")
				},
			],
			[
				"別のパッケージ",
				() => publish(payload({ "9.0.0": [sha(main)] }, { packageId: "com.shop.other", sequence: 99 })),
			],
			[
				"一致しません",
				() =>
					publish(
						payload(
							{ "9.0.0": [sha(main)] },
							{ indexUrl: "https://shop.example/other/index.json", sequence: 99 },
						),
						key,
						URL_,
					),
			],
			["古い", () => publish(payload({ "9.0.0": [sha(main)] }, { sequence: 9 }))],
			[
				"署名付き",
				() => {
					remote[URL_] = "{}"
				},
			],
		]
		for (const [message, change] of cases) {
			publish(payload({ "1.0.0": [sha(main), sha(materials)] }))
			change()
			expect(await refresh()).toContain(message)
			expect(indexes.published()).toEqual(before)
		}
	})
	it("公開済みのバージョンの中身が変わったら止める", async () => {
		publish(payload({ "1.0.0": [sha(materials), sha(main)] }, { sequence: 11 }))
		await refresh()
		expect(indexes.published()).toHaveLength(0)
		expect(indexes.list()[0]!.releases[0]!.blocked).toContain("変更されました")
	})
	it("新しいバージョンだけを1回知らせる", async () => {
		expect(indexes.takeUpdates()).toEqual([])
		publish(payload({ "1.0.0": [sha(main), sha(materials)], "1.1.0": [sha(main)] }, { sequence: 11 }))
		await refresh()
		expect(indexes.takeUpdates()).toMatchObject([{ name: "衣装", version: "1.1.0" }])
		expect(indexes.takeUpdates()).toEqual([])
	})
	it("配布を終了したバージョンを候補から外す", async () => {
		publish(payload({ "1.1.0": [sha(main)] }, { sequence: 11 }))
		await refresh()
		const { versions } = delivery.vpm.index("http://x").packages[NAME]!
		expect(versions["1.0.0"]).toMatchObject({ "vrc-get": { yanked: true } })
		expect(versions["1.1.0"]).not.toHaveProperty("vrc-get")
	})
	it("公開先の移転は、移動先の署名も確認する", async () => {
		const next = "https://new.example/index.json"
		publish(payload({ "1.0.0": [sha(main), sha(materials)] }, { sequence: 11, movedTo: next }))
		expect(await refresh()).toBeNull()
		expect(indexes.list()[0]!.url).toBe(URL_)
		publish(payload({ "9.0.0": [sha(main)] }, { sequence: 12, indexUrl: next }), evil)
		await refresh()
		expect(indexes.list()[0]!.url).toBe(URL_)
		publish(
			payload({ "1.0.0": [sha(main), sha(materials)], "1.1.0": [sha(main)] }, { sequence: 12, indexUrl: next }),
		)
		await refresh()
		expect(indexes.list()[0]!.url).toBe(next)
		expect(indexes.published()).toHaveLength(2)
	})
	it("ほかのリポジトリの偽物を警告し、受け渡しの対象にしない", async () => {
		lib.holdersOf = (name) =>
			name === NAME ? [{ key: "https://evil.example/index.json", name: "偽", version: "999.0.0" }] : []
		const { nameConflicts } = await import("../server/lib/conflicts")
		expect(nameConflicts(lib)).toMatchObject([{ vpmName: NAME, repository: { version: "999.0.0" } }])
		await expect(delivery.request(NAME, "999.0.0")).rejects.toThrow("見つかりません")
	})
})

describe("ALCOM への受け渡し", () => {
	beforeEach(subscribe)

	it("足りないファイルを1件ずつ開き、後のファイルを優先して組み立てる", async () => {
		const request = delivery.request(NAME, "1.0.0")
		expect(delivery.request(NAME, "1.0.0")).toBe(request)
		await vi.waitFor(() => expect(opened).toEqual(["https://booth.pm/downloadables/1"]))
		await receive(main, "main.zip")
		await vi.waitFor(() => expect(opened).toHaveLength(2))
		await receive(materials, "m.zip")
		await ZipReader.use(await request, async (reader) => {
			expect(reader.entries.map((e) => e.path).sort()).toEqual([
				"a.png",
				"a.png.meta",
				"m.mat",
				"m.mat.meta",
				"package.json",
				"same.mat",
				"same.mat.meta",
			])
			expect((await reader.read(reader.find("same.mat"), 100)).toString()).toBe("new")
		})
		expect(lib.files.inbox()).toHaveLength(0)
		await delivery.request(NAME, "1.0.0")
		expect(opened).toHaveLength(2)
	})
	it("配置先の異なる同一 GUID は組み立てない", async () => {
		const files = await Promise.all(
			["Assets/x.png", "Assets/y.png"].map(
				async (path) =>
					(
						await receive(
							await unityPackage({ [path]: path }, { [path]: guidOf("x") }),
							`${path.at(-5)}.unitypackage`,
						)
					).hash,
			),
		)
		await expect(assemblePackage(lib, "x", { name: NAME, version: "1.0.0" }, files)).rejects.toThrow("GUID")
	})
	it("中身の違うファイルが届いたら渡さない", async () => {
		const request = delivery.request(NAME, "1.0.0")
		await tick()
		const { hash } = await receive(Buffer.from("other"), "main.zip")
		delivery.downloaded("1", hash)
		await expect(request).rejects.toThrow("記録と一致しません")
	})
	it("届かなければ時間切れにし、やり直せる", async () => {
		delivery = new Delivery(lib, indexes, (url) => opened.push(url), 200)
		await expect(delivery.request(NAME, "1.0.0")).rejects.toThrow("受信できませんでした")
		expect(delivery.waiting()[0]!.error).toBeTruthy()
		const retry = delivery.request(NAME, "1.0.0")
		await tick()
		expect(opened).toHaveLength(2)
		delivery.dismiss(delivery.waiting()[0]!.key)
		await expect(retry).rejects.toThrow("取り消し")
	})
	it("出していないパッケージは渡さない", async () => {
		await expect(delivery.request("com.shop.other", "1.0.0")).rejects.toThrow("見つかりません")
	})
})

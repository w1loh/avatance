import { existsSync, mkdirSync, readFileSync, rmSync, symlinkSync, writeFileSync } from "node:fs"
import { join } from "node:path"
import { afterEach, beforeEach, expect, it } from "vitest"
import { readCard } from "../server/lib/card"
import { Delivery } from "../server/lib/delivery"
import { UserError } from "../server/lib/errors"
import { byContent, byGuid, Filter } from "../server/lib/fingerprint"
import { sha256 as hashOf } from "../server/lib/hash"
import { Indexes } from "../server/lib/indexes"
import { Library } from "../server/lib/library"
import { Seller } from "../server/lib/seller"
import { ProfileInput } from "../server/lib/seller/inputs"
import { restore } from "../server/lib/seller/restore"
import { open, parseCard } from "../server/lib/signing"
import { Subscriptions } from "../server/lib/subscriptions"
import { guidOf, stream, tempDir, unityPackage, vn3Pdf, zip } from "./fixtures"

const PASS = "十二文字以上の合言葉 test"
const BASE = "https://example.github.io/shop/"
const link = (id: number) => `https://manage.booth.pm/items/10/downloadables/${id}`
const vault = {
	protect: async (data: Buffer) => data.toString("base64"),
	unprotect: async (data: string) => Buffer.from(data, "base64"),
}

let dir: string
let out: string
let lib: Library
let seller: Seller
let remote: Record<string, string>
let keyId: string
const unpack = ({ name, data }: { name: string; data: string }) => readCard(name, Buffer.from(data, "base64"))
const load = async (url: string) => {
	if (!remote[url]) throw new UserError("missing", 404)
	return remote[url]
}
const start = (name: string) => {
	const library = new Library(join(dir, name))
	return { library, seller: new Seller(library, vault, load) }
}
const profile = (change = {}) => ({
	name: "ショップ",
	author: "作者",
	prefix: "com.example",
	url: BASE,
	output: out,
	...change,
})
const file = async (path: string, body: string) =>
	(await lib.files.importStream(stream(await unityPackage({ [path]: body })), `${body}.unitypackage`)).hash
const variant = (id: string) =>
	seller
		.overview()
		.items.flatMap((i) => i.variants)
		.find((v) => v.id === id)!
async function draft(id: string, version: string, files: { sha256: string; url?: string }[]) {
	const version_ = seller.drafts.save(id, { version, files })
	await seller.drafts.checkAll()
	return version_
}
const written = (path: string) => readFileSync(join(out, path), "utf8")
const publishAll = (base = BASE) => {
	for (const path of ["outfit/standard", "outfit/full", "outfit/plain", "item-1/variation-1"])
		if (existsSync(join(out, path, "index.json")))
			remote[`${base}${path}/index.json`] = written(`${path}/index.json`)
}

beforeEach(async () => {
	dir = tempDir()
	out = join(dir, "out")
	remote = {}
	;({ library: lib, seller } = start("seller"))
	await seller.profile.save(profile())
	keyId = await seller.keys.add("ショップ鍵")
	await seller.keys.backup(keyId, PASS)
})
afterEach(() => {
	lib.close()
	rmSync(dir, { recursive: true, force: true })
})

async function outfit() {
	const item = seller.catalog.addItem({ name: "Outfit" })
	const id = seller.catalog.addVariant(item, { name: "standard" })
	const sha256 = await file("Assets/a.png", "a")
	await draft(id, "1.0.0", [{ sha256, url: link(1) }])
	return { item, id, sha256 }
}

it("公開 URL は未定のまま保存し、書き出しまでに入力できる", async () => {
	const save = (url: string) => seller.profile.save(ProfileInput.parse(profile({ url })))
	await save("")
	const { id } = await outfit()
	expect(variant(id)).toMatchObject({ url: "", state: "draft", problems: ["公開 URL が未入力"] })
	await expect(seller.publisher.card(id)).rejects.toThrow("公開 URL を入力")
	expect(() => save("example")).toThrow("https から始まる")
	await save("https://example.github.io/shop")
	expect(variant(id)).toMatchObject({ url: `${BASE}outfit/standard/index.json`, state: "ready" })
	await seller.publisher.export()
	await expect(save("")).rejects.toThrow("空欄に変更できません")
})

it("書き出した内容を、購入者側で登録して更新できる", async () => {
	const { id, sha256 } = await outfit()
	expect(variant(id)).toMatchObject({
		packageId: "com.example.outfit.standard",
		url: `${BASE}outfit/standard/index.json`,
		state: "ready",
	})
	expect(await seller.publisher.export()).toMatchObject({
		variants: [{ change: "first" }],
		pageKept: false,
		moved: 0,
	})
	const card = await seller.publisher.card(id)
	expect(card.name).toBe("Outfit_standard.avatance.zip")
	expect(variant(id)).toMatchObject({ state: "exported", cardSaved: true })
	publishAll()
	const [first] = JSON.parse(JSON.parse(written("outfit/standard/index.json")).payload).versions
	const filter = new Filter("com.example.outfit.standard", first.fingerprint)
	expect([
		filter.count,
		filter.has(byGuid(guidOf("Assets/a.png"), hashOf("a"))),
		filter.has(byContent(hashOf("b"))),
	]).toEqual([1, true, false])

	const buyer = new Library(join(dir, "buyer"))
	const indexes = new Indexes(buyer, load)
	const subscriptions = new Subscriptions(buyer, indexes)
	subscriptions.receive((await unpack(card))!)
	await subscriptions.accept("com.example.outfit.standard")
	expect(indexes.published()).toMatchObject([{ version: "1.0.0", files: [{ fileId: "1", sha256 }] }])

	await draft(id, "1.1.0", [{ sha256 }, { sha256: await file("Assets/b.png", "b"), url: link(2) }])
	expect(variant(id).versions[0]!.files[0]!.url).toBe("https://booth.pm/downloadables/1")
	expect(await seller.publisher.export([id])).toMatchObject({ variants: [{ change: "update" }] })
	publishAll()
	await indexes.refreshAll()
	expect(indexes.list()[0]!.error).toBeNull()
	expect(
		indexes
			.published()
			.map((r) => r.version)
			.sort(),
	).toEqual(["1.0.0", "1.1.0"])
	buyer.close()
})

it("下書きの不足を示し、書き出しに含めない", async () => {
	const { id, sha256 } = await outfit()
	await seller.publisher.export()
	const before = written("outfit/standard/index.json")
	await draft(id, "1.0.0", [{ sha256 }])
	expect(variant(id)).toMatchObject({ state: "draft", problems: [expect.stringContaining("公開済みの 1.0.0 以下")] })
	expect(variant(id).versions[0]!.id).not.toBe(variant(id).versions[1]!.id)
	expect((await seller.publisher.export()).variants).toEqual([])
	expect(written("outfit/standard/index.json")).toBe(before)
	await expect(seller.publisher.export([id])).rejects.toThrow("以下")
})

it("URL と素材の問題を、書き出しの前に示す", async () => {
	const id = seller.catalog.addVariant(
		seller.catalog.addItem({
			name: "冬の衣装",
			category: "衣装",
			tags: ["冬服"],
			adult: true,
			keyId: seller.overview().shopKeyId,
		}),
		{ name: "通常版", avatars: ["アバターA"] },
	)
	expect(seller.overview().items.at(-1)).toMatchObject({
		category: "衣装",
		tags: ["冬服"],
		adult: true,
		keyId: seller.overview().shopKeyId,
		variants: [{ avatars: ["アバターA"] }],
	})
	expect(variant(id)).toMatchObject({
		slug: "variation-1",
		packageId: "com.example.item-1.variation-1",
		state: "draft",
		problems: ["ファイルが未追加"],
	})
	const [a, code] = [await file("Assets/a.png", "a"), await file("Assets/a.cs", "x")]
	const version = await draft(id, "", [{ sha256: a, url: "https://example.com/1" }, { sha256: code }])
	expect(variant(id).versions[0]!.problems).toEqual([
		"BOOTH の URL が未入力（1件）",
		"BOOTH の URL の形式が不正",
		"バージョンが未入力",
	])
	expect(variant(id).versions[0]!.unlinked).toContain("プログラム")
	seller.drafts.save(id, {
		id: version,
		version: "1.0.0",
		files: [
			{ sha256: a, url: link(1) },
			{ sha256: code, url: link(1) },
		],
	})
	expect(variant(id).versions[0]!.problems).toContain("BOOTH の URL が重複")
})

it("連携不可の素材を掲載し、購入者側で取得と導入の対象にする", async () => {
	const { id } = await outfit()
	const code = await file("Assets/tool.cs", "x")
	const image = (await lib.files.importStream(stream(await zip({ "main.psd": "psd" })), "main.zip")).hash
	await draft(id, "1.1.0", [{ sha256: code, url: link(2) }])
	expect(variant(id)).toMatchObject({
		state: "ready",
		versions: [{ unlinked: expect.stringContaining("asmdef") }, {}],
	})
	await seller.publisher.export()
	await draft(id, "1.2.0", [{ sha256: image, url: link(3) }])
	expect(variant(id).versions[0]!.unlinked).toContain("unitypackage を含まない")
	await seller.publisher.export()
	expect(variant(id).state).toBe("exported")
	publishAll()

	const buyer = new Library(join(dir, "buyer"))
	const indexes = new Indexes(buyer, load)
	const subscriptions = new Subscriptions(buyer, indexes)
	const opened: string[] = []
	const delivery = new Delivery(buyer, indexes, (url) => opened.push(url))
	subscriptions.receive((await unpack(await seller.publisher.card(id)))!)
	const product = await subscriptions.accept("com.example.outfit.standard")
	expect(indexes.list()[0]!.releases.map((r) => [r.version, r.alcom, r.placement])).toEqual([
		["1.2.0", false, "assets-only"],
		["1.1.0", false, "assets-only"],
		["1.0.0", true, null],
	])
	expect(indexes.published().map((r) => r.version)).toEqual(["1.0.0"])
	expect(buyer.products.list()[0]!.hasError).toBe(true)
	expect(() => delivery.fetch("com.example.outfit.standard", "9.0.0")).toThrow("見つかりません")
	delivery.fetch("com.example.outfit.standard", "1.1.0")
	delivery.fetch("com.example.outfit.standard", "1.1.0")
	await expect.poll(() => opened).toEqual(["https://booth.pm/downloadables/2"])
	expect(delivery.waiting()).toMatchObject([
		{ packageId: "com.example.outfit.standard", version: "1.1.0", error: null },
	])
	await buyer.files.importStream(stream(readFileSync(lib.store.blobPath(code))), "x.unitypackage")
	await expect.poll(() => delivery.waiting()).toEqual([])
	expect(indexes.forProduct(product)!.releases[1]).toMatchObject({
		ready: true,
		contents: [{ hash: code, kind: "unity" }],
	})
	expect(buyer.files.inbox()).toEqual([])
	buyer.close()
})

it("配置先の推奨を掲載し、購入者側の初期値に反映する", async () => {
	const { id, sha256 } = await outfit()
	await seller.publisher.export()
	const code = await file("Assets/tool.cs", "x")
	seller.drafts.save(id, { version: "1.1.0", placement: "packages", files: [{ sha256: code, url: link(2) }] })
	await seller.drafts.checkAll()
	expect(variant(id).versions[0]).toMatchObject({ placement: "packages", unlinked: expect.any(String) })
	await seller.publisher.export()
	seller.drafts.save(id, { version: "1.2.0", placement: "assets", files: [{ sha256, url: link(1) }] })
	await seller.drafts.checkAll()
	await seller.publisher.export()
	publishAll()
	const versions = JSON.parse(JSON.parse(written("outfit/standard/index.json")).payload).versions
	expect(versions.map((v: { placement?: string }) => v.placement)).toEqual(["assets", "assets-only", undefined])

	const buyer = new Library(join(dir, "buyer"))
	const indexes = new Indexes(buyer, load)
	const subscriptions = new Subscriptions(buyer, indexes)
	subscriptions.receive((await unpack(await seller.publisher.card(id)))!)
	const product = await subscriptions.accept("com.example.outfit.standard")
	expect(indexes.list()[0]!.releases.map((r) => [r.version, r.alcom, r.placement])).toEqual([
		["1.2.0", true, "assets"],
		["1.1.0", false, "assets-only"],
		["1.0.0", true, null],
	])
	expect(buyer.products.get(product).published).toBe(false)
	expect(indexes.published().map((r) => r.version)).toEqual([])
	buyer.close()
})

it("公開済みのバージョンを変更しない", async () => {
	const { id, sha256 } = await outfit()
	await seller.publisher.export()
	const [published] = variant(id).versions
	expect(() => seller.drafts.save(id, { id: published!.id, version: "2.0.0", files: [{ sha256 }] })).toThrow(
		"変更不可",
	)
	expect(() => seller.drafts.remove(published!.id)).toThrow("削除不可")
	seller.drafts.withdraw(published!.id, true)
	expect(variant(id).state).toBe("ready")
	await seller.publisher.export()
	expect(JSON.parse(JSON.parse(written("outfit/standard/index.json")).payload).versions).toEqual([])
})

it("鍵を、バリエーション、商品、ショップの順に使用する", async () => {
	const { item, id } = await outfit()
	const other = await seller.keys.add("商品の鍵")
	const third = await seller.keys.add("バリエーションの鍵")
	expect(variant(id).usedKeyId).toBe(keyId)
	seller.catalog.patchItem(item, { keyId: other })
	expect(variant(id)).toMatchObject({ usedKeyId: other, state: "draft", problems: ["鍵のバックアップが未作成"] })
	seller.catalog.patchVariant(id, { keyId: third })
	expect(variant(id).usedKeyId).toBe(third)
	expect(() => seller.keys.remove(third)).toThrow("使用中")
	seller.catalog.patchVariant(id, { keyId: null })
	seller.catalog.patchItem(item, { keyId: null })
	expect(variant(id).state).toBe("ready")
	seller.keys.remove(third)
})

it("鍵の更新後に、.avatance の差し替えを案内する", async () => {
	const { id } = await outfit()
	await seller.publisher.export()
	await seller.publisher.card(id)
	const next = await seller.keys.replace(keyId, "新しい鍵")
	await seller.keys.backup(next, PASS)
	expect(variant(id)).toMatchObject({ usedKeyId: next, state: "ready", cardSaved: false })
	expect(await seller.publisher.export()).toMatchObject({ variants: [{ change: "replace" }] })
	expect(variant(id).state).toBe("card")
	open(written("outfit/standard/index.json"), parseCard((await unpack(await seller.publisher.card(id)))!).publicKey)
	expect(variant(id).state).toBe("exported")
})

it("公開先を変更すると、旧 URL 用の移転情報を作成する", async () => {
	const { id } = await outfit()
	await seller.publisher.export()
	const { publicKey } = parseCard((await unpack(await seller.publisher.card(id)))!)
	const next = "https://new.example/"
	await seller.profile.save(profile({ url: next }))
	expect(variant(id)).toMatchObject({ state: "ready", moved: [`${BASE}outfit/standard/index.json`] })
	expect((await seller.publisher.export()).moved).toBe(1)
	expect(open(written("outfit/standard/index.json"), publicKey).movedTo).toBeUndefined()
	expect((await seller.publisher.archive(true)).includes("outfit/standard/index.json")).toBe(true)

	await seller.profile.save(profile())
	await seller.publisher.export()
	seller.catalog.patchVariant(id, { slug: "plain" })
	await seller.publisher.export()
	expect(open(written("outfit/standard/index.json"), publicKey).movedTo).toBe(`${BASE}outfit/plain/index.json`)
	expect(open(written("outfit/plain/index.json"), publicKey).indexUrl).toBe(`${BASE}outfit/plain/index.json`)
})

it("別の PC で、鍵と出力先から復元し、番号を減らさない", async () => {
	const { id, sha256 } = await outfit()
	await seller.publisher.export()
	await seller.publisher.card(id)
	const backup = await seller.keys.backup(keyId, PASS)
	const before = JSON.parse(JSON.parse(written("outfit/standard/index.json")).payload)
	const { library, seller: moved } = start("moved")
	await moved.profile.save(profile())
	await expect(moved.keys.import(backup.text, "wrong passphrase")).rejects.toThrow("一致しない")
	await moved.keys.import(backup.text, PASS)
	expect(await restore(moved)).toEqual({ restored: 1, skipped: 0 })
	expect(await restore(moved)).toEqual({ restored: 0, skipped: 1 })
	const [restored] = moved.overview().items[0]!.variants
	expect(restored).toMatchObject({
		name: "standard",
		packageId: "com.example.outfit.standard",
		state: "exported",
		versions: [{ version: "1.0.0", state: "published", files: [{ sha256, saved: false }] }],
	})
	const added = (
		await library.files.importStream(stream(await unityPackage({ "Assets/c.png": "c" })), "c.unitypackage")
	).hash
	moved.drafts.save(restored!.id, { version: "1.1.0", files: [{ sha256: added, url: link(3) }] })
	await moved.drafts.checkAll()
	await moved.publisher.export()
	expect(JSON.parse(JSON.parse(written("outfit/standard/index.json")).payload).sequence).toBeGreaterThan(
		before.sequence,
	)
	library.close()
})

it("出力先の既存のファイルと、外部のフォルダを変更しない", async () => {
	const { id } = await outfit()
	mkdirSync(out, { recursive: true })
	writeFileSync(join(out, "index.html"), "自作")
	expect((await seller.publisher.export()).pageKept).toBe(true)
	expect(written("index.html")).toBe("自作")
	rmSync(join(out, "index.html"))
	await seller.publisher.export()
	expect(written("index.html")).toContain("Outfit")
	expect(written("index.html")).not.toContain(dir)

	rmSync(join(out, "outfit"), { recursive: true })
	mkdirSync(join(out, "outfit", "standard"), { recursive: true })
	writeFileSync(join(out, "outfit", "standard", "index.json"), '{"mine":true}')
	await expect(seller.publisher.export()).rejects.toThrow("Avatance 以外")
	rmSync(join(out, "outfit"), { recursive: true })
	mkdirSync(join(dir, "outside"))
	symlinkSync(join(dir, "outside"), join(out, "outfit"), "junction")
	await expect(seller.publisher.export()).rejects.toThrow("外への書き込み")
	expect(existsSync(join(dir, "outside", "standard", "index.json"))).toBe(false)
	expect(() => seller.catalog.patchVariant(id, { slug: "../x" })).toThrow()
})

it("公開中の内容を確認する", async () => {
	const { id } = await outfit()
	await seller.publisher.export()
	expect((await seller.verifier.verify(id)).result).toBe("missing")
	publishAll()
	expect((await seller.verifier.verify(id)).result).toBe("same")
	await draft(id, "1.1.0", [{ sha256: await file("Assets/b.png", "b"), url: link(2) }])
	await seller.publisher.export()
	expect((await seller.verifier.verify(id)).result).toBe("old")
	remote[`${BASE}outfit/standard/index.json`] = "<html>"
	expect((await seller.verifier.verify(id)).result).toBe("different")
})

it("ショップ情報の形式を検査する", async () => {
	expect(ProfileInput.parse(profile({ url: "https://example.github.io/shop", output: "" })).url).toBe(BASE)
	for (const change of [
		{ url: "http://example.com/" },
		{ url: "https://a:b@example.com/" },
		{ url: "x" },
		{ prefix: "example" },
		{ prefix: "com.vrchat" },
		{ prefix: "local.avatance" },
		{ output: "out" },
	]) {
		expect(() => ProfileInput.parse(profile(change)), JSON.stringify(change)).toThrow()
	}
	await expect(seller.profile.save(profile({ output: join(lib.dataDir, "x") }))).rejects.toThrow("内部")
})

it("種類、推奨タグ、対応アバターを、購入者側の初期値に使用する", async () => {
	const { item, id } = await outfit()
	seller.catalog.patchItem(item, { category: "衣装", tags: ["冬服", "学生"], adult: true })
	seller.catalog.patchVariant(id, { avatars: ["架空のアバター"] })
	await seller.publisher.export()
	publishAll()
	const buyer = new Library(join(dir, "buyer"))
	const indexes = new Indexes(buyer, load)
	const offers = new Subscriptions(buyer, indexes)
	const { packageId } = offers.receive((await unpack(await seller.publisher.card(id)))!)
	const product = await offers.accept(packageId)
	const found = buyer.products.list().find((p) => p.id === product)!
	expect(found).toMatchObject({
		avatars: ["架空のアバター"],
		sourceTags: ["冬服", "学生"],
		tags: [],
		adult: true,
		url: "https://booth.pm/ja/items/10",
	})
	expect(buyer.labels.list("categories").find((c) => c.id === found.categoryId)?.name).toBe("衣装")
	buyer.products.patch(product, { avatars: ["別のアバター"] })
	await indexes.refresh(packageId)
	expect(buyer.avatars.ofProduct(product)).toEqual(["別のアバター"])
	seller.catalog.patchItem(item, { tags: ["夏服"] })
	expect(variant(id).state).toBe("ready")
	buyer.close()
})

it("バックアップのない鍵に変更した場合は、書き出しの前に .avatance の差し替えを求めない", async () => {
	const { id } = await outfit()
	await seller.publisher.export()
	await seller.publisher.card(id)
	const next = await seller.keys.replace(keyId, "新しい鍵")
	expect(variant(id)).toMatchObject({ state: "draft", problems: ["鍵のバックアップが未作成"] })
	await seller.keys.backup(next, PASS)
	expect(variant(id).state).toBe("ready")
	await seller.publisher.export()
	expect(variant(id).state).toBe("card")
	await seller.publisher.card(id)
	expect(variant(id).state).toBe("exported")
})

it("対応アバターを入力しない種類では、対応アバターを書き出さない", async () => {
	const { item, id } = await outfit()
	seller.catalog.patchItem(item, { category: "衣装" })
	seller.catalog.patchVariant(id, { avatars: ["架空のアバター"] })
	await seller.publisher.export()
	const category = lib.labels.list("categories").find((c) => c.name === "衣装")!.id
	lib.labels.setAvatarScope(category, "none")
	expect(variant(id).state).toBe("ready")
	await seller.publisher.export()
	expect(variant(id).state).toBe("exported")
	lib.labels.setAvatarScope(category, "wearable")
	expect(variant(id).state).toBe("ready")
})

it("同梱の VN3 ライセンスをバージョンごとに読み込み、配布インデックスで購入者に示す", async () => {
	const item = seller.catalog.addItem({ name: "Outfit" })
	const id = seller.catalog.addVariant(item, { name: "standard" })
	const data = await zip({
		"outfit/a.unitypackage": await unityPackage({ "Assets/a.png": "a" }),
		"outfit/利用規約_ja.pdf": vn3Pdf(),
	})
	const { hash } = await lib.files.importStream(stream(data), "outfit.zip")
	await draft(id, "1.0.0", [{ sha256: hash, url: link(1) }])
	const found = variant(id).versions[0]!.license
	expect(found).toMatchObject({ base: "1.10", document: { sha256: hash, path: "outfit/利用規約_ja.pdf" } })
	await seller.publisher.export()
	publishAll()
	const buyer = new Library(join(dir, "buyer"))
	const indexes = new Indexes(buyer, load)
	const offers = new Subscriptions(buyer, indexes)
	const { packageId } = offers.receive((await unpack(await seller.publisher.card(id)))!)
	const product = await offers.accept(packageId)
	expect(indexes.forProduct(product)!.releases[0]!.license).toMatchObject({ base: "1.10", version: "1.02" })
	buyer.close()

	const plain = await file("Assets/b.png", "b")
	const next = await draft(id, "1.1.0", [{ sha256: plain, url: link(2) }])
	expect(variant(id).versions.find((v) => v.id === next)!.license).toEqual(found)
	seller.drafts.setLicense(next, { ...found!, document: undefined, version: "手動" })
	seller.drafts.save(id, { id: next, version: "1.1.0", files: [{ sha256: hash, url: link(1) }] })
	expect(variant(id).versions.find((v) => v.id === next)!.license?.version).toBe("手動")
	seller.drafts.setLicense(next, null)
	expect(variant(id).versions.find((v) => v.id === next)!.license).toEqual(found)
})

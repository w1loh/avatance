import { existsSync, readFileSync, rmSync, writeFileSync } from "node:fs"
import { join } from "node:path"
import { afterEach, beforeEach, expect, it, vi } from "vitest"
import { readCard } from "../server/lib/card"
import { UserError } from "../server/lib/errors"
import { Indexes } from "../server/lib/indexes"
import { Library } from "../server/lib/library"
import { Seller } from "../server/lib/seller"
import { restore } from "../server/lib/seller/restore"
import { Output } from "../server/lib/site"
import { Subscriptions } from "../server/lib/subscriptions"
import { isThumbnail } from "../server/lib/webp"
import { dataUrl, stream, tempDir, unityPackage, webp } from "./fixtures"

const BASE = "https://example.github.io/shop/"
const ID = "com.example.outfit.standard"
const PATH = "outfit/standard/thumbnail.webp"
const [red, blue] = [webp("red"), webp("blue")]
const vault = {
	protect: async (data: Buffer) => data.toString("base64"),
	unprotect: async (data: string) => Buffer.from(data, "base64"),
}

let dir: string
let out: string
let lib: Library
let buyer: Library
let indexes: Indexes
let subscriptions: Subscriptions
let seller: Seller
let item: string
let variant: string
let requests: string[]
const read = async (url: string) => {
	const path = join(out, url.slice(BASE.length))
	if (!existsSync(path)) throw new UserError("missing", 404)
	return readFileSync(path)
}
const load = async (url: string) => (await read(url)).toString("utf8")
const loadImage = (url: string) => {
	requests.push(url)
	return read(url)
}
const start = (name: string) => {
	const library = new Library(join(dir, name))
	return {
		library,
		seller: new Seller(library, vault, load, loadImage),
	}
}
const state = () => seller.overview().items[0]!.variants[0]!
const register = async () => {
	const card = await seller.publisher.card(variant)
	subscriptions.receive((await readCard(card.name, Buffer.from(card.data, "base64")))!)
	return subscriptions.accept(ID)
}
const image = (id: string) => {
	const { thumbnail } = buyer.products.get(id)
	return thumbnail && readFileSync(join(buyer.dataDir, "thumbnails", thumbnail))
}

beforeEach(async () => {
	dir = tempDir()
	out = join(dir, "out")
	requests = []
	;({ library: lib, seller } = start("seller"))
	buyer = new Library(join(dir, "buyer"))
	indexes = new Indexes(buyer, load, loadImage)
	subscriptions = new Subscriptions(buyer, indexes)
	await seller.profile.save({ name: "ショップ", author: "作者", prefix: "com.example", url: BASE, output: out })
	await seller.keys.backup(await seller.keys.add("鍵"), "十二文字以上の合言葉 test")
	item = seller.catalog.addItem({ name: "Outfit" })
	variant = seller.catalog.addVariant(item, { name: "standard" })
	const file = await lib.files.importStream(stream(await unityPackage({ "Assets/a.png": "a" })), "a.unitypackage")
	seller.drafts.save(variant, {
		version: "1.0.0",
		files: [{ sha256: file.hash, url: "https://manage.booth.pm/items/10/downloadables/1" }],
	})
	await seller.drafts.checkAll()
})
afterEach(() => {
	lib.close()
	buyer.close()
	rmSync(dir, { recursive: true, force: true })
})

it("500×500 の WebP のみ受け付ける", () => {
	expect([
		isThumbnail(red),
		isThumbnail(webp("", 501)),
		isThumbnail(Buffer.from("<svg/>")),
		isThumbnail(Buffer.concat([red, Buffer.alloc(600_000)])),
	]).toEqual([true, false, false, false])
	expect(() => seller.catalog.patchItem(item, { thumbnail: dataUrl(webp("", 400)) })).toThrow()
	expect(() => seller.catalog.patchItem(item, { thumbnail: "data:image/png;base64,AAAA" })).toThrow()
})

it("画像を書き出し、購入者の商品に反映して、変更時のみ取得する", async () => {
	seller.catalog.patchItem(item, { thumbnail: dataUrl(red) })
	await seller.publisher.export()
	expect(readFileSync(join(out, PATH))).toEqual(red)
	const id = await register()
	expect(image(id)).toEqual(red)
	await indexes.refreshAll()
	expect(requests).toEqual([BASE + PATH])

	seller.catalog.patchItem(item, { thumbnail: dataUrl(blue) })
	expect(state().state).toBe("ready")
	await seller.publisher.export()
	await indexes.refreshAll()
	expect(image(id)).toEqual(blue)
})

it("書き出し前の変更は、公開用のファイルに影響しない", async () => {
	seller.catalog.patchItem(item, { thumbnail: dataUrl(red) })
	await seller.publisher.export()
	seller.catalog.patchItem(item, { thumbnail: dataUrl(blue) })
	seller.profile.setPage(false)
	await seller.publisher.export([])
	expect(readFileSync(join(out, PATH))).toEqual(red)
})

it("記録と異なる画像は使用せず、公開の確認で知らせる", async () => {
	seller.catalog.patchItem(item, { thumbnail: dataUrl(red) })
	await seller.publisher.export()
	expect(await seller.verifier.verify(variant)).toMatchObject({ result: "same" })
	writeFileSync(join(out, PATH), blue)
	const id = await register()
	expect(image(id)).toBeNull()
	expect(await seller.verifier.verify(variant)).toMatchObject({
		result: "different",
		message: expect.stringContaining("異なります"),
	})
	rmSync(join(out, PATH))
	expect(await seller.verifier.verify(variant)).toMatchObject({
		result: "different",
		message: expect.stringContaining("取得できません"),
	})
	writeFileSync(join(out, PATH), red)
	await indexes.refreshAll()
	expect(image(id)).toEqual(red)
})

it("書き出し中に編集した場合は、何も記録しない", async () => {
	vi.spyOn(Output.prototype, "sequence").mockImplementationOnce(async () => {
		seller.catalog.patchItem(item, { thumbnail: dataUrl(blue) })
		return 0
	})
	await expect(seller.publisher.export()).rejects.toThrow("書き出し中に内容が変更されました")
	expect(state().state).toBe("ready")
	await seller.publisher.export()
	expect(state().state).toBe("exported")
})

it("購入者が設定した画像を優先する", async () => {
	seller.catalog.patchItem(item, { thumbnail: dataUrl(red) })
	await seller.publisher.export()
	const id = await register()
	const own = webp("own")
	await buyer.thumbnails.set(id, dataUrl(own), true)
	seller.catalog.patchItem(item, { thumbnail: dataUrl(blue) })
	await seller.publisher.export()
	await indexes.refreshAll()
	expect(image(id)).toEqual(own)
})

it("出力先にある別の画像を上書きしない", async () => {
	await seller.publisher.export()
	writeFileSync(join(out, PATH), "mine")
	seller.catalog.patchItem(item, { thumbnail: dataUrl(red) })
	await expect(seller.publisher.export()).rejects.toThrow("Avatance 以外")
})

it("出力先から、画像も復元する", async () => {
	seller.catalog.patchItem(item, { thumbnail: dataUrl(red) })
	await seller.publisher.export()
	const key = await seller.keys.backup(seller.overview().keys[0]!.id, "十二文字以上の合言葉 test")
	const next = start("next")
	await next.seller.profile.save({ name: "ショップ", author: "作者", prefix: "com.example", url: BASE, output: out })
	await next.seller.keys.import(key.text, "十二文字以上の合言葉 test")
	expect(await restore(next.seller)).toEqual({ restored: 1, skipped: 0 })
	const [restored] = next.seller.overview().items
	expect(next.seller.images.get(restored!.thumbnail!)).toEqual(red)
	expect(restored!.variants[0]).toMatchObject({ state: "exported" })
	next.library.close()
})

import type { DownloadRequest } from "@avatance/shared"
// @vitest-environment jsdom
import { describe, expect, it, vi } from "vitest"
import { AppError } from "../lib/app"
import { readItem } from "../lib/item"
import { parseDetails, parseFiles, parseItem, parseLibrary } from "../lib/parse"
import { Queue } from "../lib/queue"

const html = (body: string) => new DOMParser().parseFromString(body, "text/html")
const file = (id: number, name: string) => `<div class="row"><div><div class="text-14">${name}</div></div>
  <div class="js-download-button" data-href="https://booth.pm/downloadables/${id}"><span class="text-14">ダウンロード</span></div>
  <div class="js-download-button" data-href="https://booth.pm/downloadables/${id}"></div></div>`
const card = (
	id: number,
	files: string,
) => `<div class="bg-white"><a href="https://booth.pm/ja/items/${id}"><img src="https://booth.pximg.net/c/300x300/${id}.jpg"></a>
  <a href="https://booth.pm/ja/items/${id}"><div class="font-bold">衣装 ${id}</div></a>
  <a class="no-underline" href="https://shop.booth.pm/"><div>店</div></a>${files}</div>`

describe("ライブラリの読み取り", () => {
	it("商品ごとにファイルをまとめる", () => {
		const page = parseLibrary(
			html(`<main>${card(1, file(10, "a_v1.zip") + file(11, "b.zip"))}${card(2, file(20, "c.zip"))}</main>`),
		)
		expect(page.failed).toBe(0)
		expect(page.images).toEqual({
			1: "https://booth.pximg.net/c/300x300/1.jpg",
			2: "https://booth.pximg.net/c/300x300/2.jpg",
		})
		expect(page.products).toEqual([
			{
				itemId: "1",
				name: "衣装 1",
				shop: "店",
				files: [
					{ fileId: "10", name: "a_v1.zip" },
					{ fileId: "11", name: "b.zip" },
				],
			},
			{ itemId: "2", name: "衣装 2", shop: "店", files: [{ fileId: "20", name: "c.zip" }] },
		])
	})
	it("構造が変わったら、登録せずに件数を返す", () => {
		const page = parseLibrary(
			html(`<div class="js-download-button" data-href="https://booth.pm/downloadables/1"></div>`),
		)
		expect([page.products.length, page.failed]).toEqual([0, 1])
	})
	it("BOOTH 以外のリンクを無視する", () => {
		expect(
			parseLibrary(
				html(`<div class="js-download-button" data-href="https://evil.example/downloadables/1"></div>`),
			).buttons.size,
		).toBe(0)
	})
})

describe("商品ページの読み取り", () => {
	const page = (data: unknown) => html(`<script type="application/ld+json">${JSON.stringify(data)}</script>`)
	const product = { "@type": "Product", name: "衣装", brand: { name: "店" }, image: "https://booth.pximg.net/a.jpg" }
	it("商品名とショップを読む", () => {
		expect(parseItem(page(product), "https://shop.booth.pm/items/5?from=x")).toEqual({
			itemId: "5",
			name: "衣装",
			shop: "店",
			image: "https://booth.pximg.net/a.jpg",
		})
	})
	it("カテゴリ、タグ、種類、ファイルを読む", () => {
		const tag = (value: string, label = value) =>
			`<a href="https://booth.pm/ja/items?tags%5B%5D=${encodeURIComponent(value)}"><div>${label}</div></a>`
		const root =
			html(`<div id="js-item-category-breadcrumbs"><nav><a href="/a">3Dモデル</a><i></i><a href="/b">3D衣装</a></nav></div>
      ${tag("しなの")}${tag("しなの")}${tag("VRChat", "「VRChat」の人気作品を見る")}<div class="variation-name"> 桔梗用 </div>
      <a href="https://booth.pm/downloadables/12"></a><div data-href="https://booth.pm/downloadables/13"></div>`)
		expect(parseDetails(root)).toEqual({ category: "3D衣装", tags: ["しなの"], options: ["桔梗用"] })
		expect(parseFiles(root)).toEqual(["12", "13"])
	})
	it("BOOTH 以外の画像と、読み取れないページを使わない", () => {
		expect(
			parseItem(page({ ...product, image: "https://evil.example/a.jpg" }), "https://booth.pm/ja/items/5")?.image,
		).toBeNull()
		expect(parseItem(html("<p></p>"), "https://booth.pm/ja/items/5")).toBeNull()
	})
})

describe("商品情報の読み取り", () => {
	const data = {
		id: 5,
		name: " 衣装 ",
		is_adult: true,
		shop: { name: "店" },
		category: { name: "3D衣装" },
		tags: [{ name: "しなの" }, { name: "しなの" }, {}],
		variations: [{ name: "桔梗用" }],
		images: [{ original: "https://booth.pximg.net/a.jpg" }],
	}
	it("必要な項目だけを読む", () => {
		expect(readItem("5", data)).toEqual({
			product: { itemId: "5", name: "衣装", shop: "店" },
			image: "https://booth.pximg.net/a.jpg",
			details: { category: "3D衣装", tags: ["しなの"], options: ["桔梗用"], adult: true },
		})
	})
	it("別の商品や、想定外の形式を使わない", () => {
		expect(readItem("6", data)).toBeNull()
		expect(readItem("5", null)).toBeNull()
		expect(
			readItem("5", { id: 5, name: "衣装", tags: "x", images: [{ original: "https://evil.example/a.jpg" }] }),
		).toMatchObject({ image: null, details: { tags: [], adult: false } })
	})
})

describe("未送信の保管", () => {
	const setup = (send: (item: DownloadRequest) => Promise<unknown>) => {
		let items: DownloadRequest[] = []
		return new Queue(
			{
				get: async () => items,
				set: async (next) => {
					items = next
				},
			},
			send,
		)
	}
	const item = (id: string) => ({ fileId: id, path: `C:\\${id}.zip` })

	it("アプリの停止中はためて、起動後に送る", async () => {
		const send = vi.fn().mockRejectedValueOnce(new AppError("停止中", 0)).mockResolvedValue({})
		const queue = setup(send)
		await queue.add(item("1"))
		await queue.add(item("2"))
		expect((await queue.flush()).left).toBe(2)
		expect(send).toHaveBeenCalledTimes(1)
		expect(await queue.flush()).toEqual({ left: 0, errors: [] })
	})
	it("送り直しても無駄なものは外し、残りを送る", async () => {
		const queue = setup(async ({ fileId }) => {
			if (fileId === "1") throw new AppError("なし", 404)
		})
		await queue.add(item("1"))
		await queue.add(item("2"))
		expect(await queue.flush()).toEqual({ left: 0, errors: ["なし"] })
	})
	it("接続前のものは残す", async () => {
		const queue = setup(async () => {
			throw new AppError("未接続", 401)
		})
		await queue.add(item("1"))
		expect((await queue.flush()).left).toBe(1)
	})
})

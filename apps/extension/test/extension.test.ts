import type { DownloadRequest } from "@avatance/shared"
// @vitest-environment jsdom
import { describe, expect, it, vi } from "vitest"
import { AppError } from "../lib/app"
import { type Card, pickTab, viewOf } from "../lib/cards"
import { markDownload, openCard, startFile, updateFile } from "../lib/deck"
import { readItem } from "../lib/item"
import { parseDetails, parseFiles, parseItem, parseLibrary } from "../lib/parse"
import { Queue } from "../lib/queue"
import { findThumbs } from "../lib/thumb"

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
	it("商品ごとのカードの要素を返す", () => {
		const page = parseLibrary(html(`<main>${card(1, file(10, "a.zip") + file(11, "b.zip"))}</main>`))
		expect(page.cards.get("1")?.querySelector(".font-bold")?.textContent).toBe("衣装 1")
		expect(page.buttons.get("11")?.dataset.href).toBe("https://booth.pm/downloadables/11")
	})
	it("注文詳細のファイル名とショップを読む", () => {
		const row = (id: number, name: string) => `<div class="legacy-list-item"><div class="legacy-list-item__center">
		  <div>${name}</div><div class="flex"><div><div class="js-download-button" data-href="https://booth.pm/downloadables/${id}"><button>ダウンロード</button></div></div></div></div></div>`
		const page = parseLibrary(
			html(`<div class="l-order-detail-by-shop"><b><a class="nav" href="https://shop.booth.pm/">店</a></b>
			<div class="sheet"><a href="https://shop.booth.pm/items/3"><img src="https://booth.pximg.net/c/72x72/3.jpg"></a>
			<div class="text-14"><b><a class="nav" href="https://shop.booth.pm/items/3">衣装 3</a></b></div>
			<div class="list">${row(30, "a.zip")}${row(31, "b.zip")}</div></div></div>`),
		)
		expect(page.products).toEqual([
			{
				itemId: "3",
				name: "衣装 3",
				shop: "店",
				files: [
					{ fileId: "30", name: "a.zip" },
					{ fileId: "31", name: "b.zip" },
				],
			},
		])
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

describe("ダウンロードのカード", () => {
	const base: Card = {
		key: "1",
		tabId: 3,
		product: { itemId: "1", name: "ロングコート", shop: "店" },
		image: null,
		files: [],
		group: null,
		at: 0,
	}
	const hash = (n: number) => String(n).repeat(64)

	it("受け取り中から未整理への追加までを表す", () => {
		const downloading = viewOf({ ...base, files: [{ fileId: "10", name: "", step: "downloading" }] })
		expect([downloading.tone, downloading.title, downloading.files]).toEqual([
			"busy",
			"ロングコートをダウンロードしています",
			[],
		])
		const done = viewOf({ ...base, files: [{ fileId: "10", name: "a.zip", step: "inbox", hash: hash(1) }] })
		expect(done).toMatchObject({
			tone: "done",
			title: "1 件を未整理に追加しました",
			action: "reveal",
			files: ["a.zip"],
		})
		expect(viewOf({ ...base, files: [{ fileId: "10", name: "a.zip", step: "update", hash: hash(1) }] }).title).toBe(
			"ロングコートの新しいバージョンです",
		)
	})
	it("まとめたダウンロードは全件が届くまで待ち、届いたら1つのリリースにする", () => {
		const group = { ...base, group: ["10", "11"] }
		const one = viewOf({ ...group, files: [{ fileId: "10", name: "a.zip", step: "inbox", hash: hash(1) }] })
		expect([one.tone, one.detail]).toEqual(["busy", "1 / 2 件を受け取りました"])
		const extra = viewOf({
			...group,
			files: [
				{ fileId: "10", name: "a.zip", step: "inbox", hash: hash(1) },
				{ fileId: "12", name: "c.zip", step: "inbox", hash: hash(3) },
			],
		})
		expect(extra.detail).toBe("1 / 2 件を受け取りました")
		const both = viewOf({
			...group,
			files: [
				{ fileId: "10", name: "a.zip", step: "inbox", hash: hash(1) },
				{ fileId: "11", name: "b.zip", step: "inbox", hash: hash(2) },
			],
		})
		expect([both.tone, both.action]).toEqual(["done", "release"])
	})
	it("未起動と失敗と保存済みを区別する", () => {
		const of = (step: "waiting" | "failed" | "saved" | "ignored") =>
			viewOf({ ...base, files: [{ fileId: "10", name: "a.zip", step, error: "壊れています" }] })
		expect([of("waiting").tone, of("waiting").action]).toEqual(["wait", "launch"])
		expect([of("failed").tone, of("failed").detail]).toEqual(["error", "壊れています"])
		expect([of("saved").title, of("saved").action]).toEqual(["Avatance に保存済みです", null])
		expect(of("ignored").title).toBe("除外している商品のため取り込みませんでした")
	})
	it("やり直した後は、前のダウンロードの取り消しを無視する", async () => {
		const stored: Record<string, any> = {}
		const sent: [number, any][] = []
		vi.stubGlobal("browser", {
			storage: {
				session: {
					get: async () => structuredClone(stored),
					set: async (values: object) => void Object.assign(stored, structuredClone(values)),
				},
			},
			tabs: { sendMessage: async (tabId: number, { view }: any) => void sent.push([tabId, view]) },
		})
		const from = (tabId: number) => ({ key: "1", tabId, product: null, image: null, group: null })
		const latest = () => [sent.at(-1)![0], sent.at(-1)![1].tone]
		await startFile("10", from(1), 100)
		await markDownload("10", 100, true)
		expect(latest()).toEqual([1, "error"])
		await startFile("10", from(2), 101)
		expect(latest()).toEqual([2, "busy"])
		await markDownload("10", 100, true)
		expect(latest()).toEqual([2, "busy"])
		await updateFile("10", { step: "inbox", hash: "a" })
		await markDownload("10", 101, true)
		expect(latest()).toEqual([2, "done"])
		await openCard({ ...from(3), group: ["10", "11"] })
		await startFile("10", from(3), 102)
		await markDownload("10", 102, true)
		await startFile("10", from(3), 103)
		expect(stored.cards.at(-1)).toMatchObject({ group: ["10", "11"], files: [{ downloadId: 103 }] })
		vi.unstubAllGlobals()
	})
	it("中断したファイルを待たず、残りの結果を示す", () => {
		const file = (fileId: string, step: "stopped" | "downloading" | "inbox") => ({
			fileId,
			name: "a.zip",
			step,
			hash: fileId.repeat(32),
		})
		const only = viewOf({ ...base, files: [file("10", "stopped")] })
		expect([only.tone, only.title, only.action]).toEqual(["error", "ダウンロードが中断されました", null])
		const group = { ...base, group: ["10", "11", "12"] }
		const busy = viewOf({
			...group,
			files: [file("10", "stopped"), file("11", "inbox"), file("12", "downloading")],
		})
		expect([busy.tone, busy.detail]).toEqual(["busy", "1 / 2 件を受け取りました"])
		const rest = viewOf({ ...group, files: [file("10", "stopped"), file("11", "inbox"), file("12", "inbox")] })
		expect([rest.tone, rest.action, rest.detail]).toEqual(["done", "release", "1 件のダウンロードが中断されました"])
	})
	it("ダウンロード元のタブを探す", () => {
		const tabs = [
			{ id: 1, url: "https://accounts.booth.pm/library" },
			{ id: 2, url: "https://booth.pm/ja/items/5" },
		]
		const itemPage = (url: string) => url.endsWith("/items/5")
		expect(pickTab(tabs, "https://accounts.booth.pm/library", itemPage)).toBe(1)
		expect(pickTab(tabs, "", itemPage)).toBe(2)
		expect(pickTab(tabs, "https://example.com/", () => false)).toBeNull()
	})
})

describe("商品一覧の印", () => {
	it("最近見た商品の並びを除き、商品ごとの説明欄を選ぶ", () => {
		vi.spyOn(HTMLElement.prototype, "offsetWidth", "get").mockReturnValue(170)
		const link = (id: number) => `<a href="https://booth.pm/ja/items/${id}"><img></a>`
		const item = (id: number) =>
			`<li><div style="position: relative">${link(id)}</div><div class="summary"><a href="https://booth.pm/ja/items/${id}">衣装 ${id}</a></div></li>`
		document.body.innerHTML = `<div><div style="position: relative">${link(1)}${link(2)}</div></div>
			<div><div style="position: relative">${link(3)}</div></div><main><ul>${item(1)}${item(2)}</ul></main>`
		const found = findThumbs(document)
		expect([...found.keys()]).toEqual(["1", "2"])
		expect([...found.values()].flat().map((e) => e.className)).toEqual(["summary", "summary"])
		vi.restoreAllMocks()
	})
})

import { createReadStream, mkdirSync, rmSync, writeFileSync } from "node:fs"
import { join } from "node:path"
import { expect, it } from "vitest"
import { boardPalette, isBoardColors, mixColor } from "../app/utils/boardColors"
import { packShelves } from "../app/utils/boardFont"
import { parseRanges } from "../app/utils/boardGlyphs"
import { layoutBoard, wrapText } from "../app/utils/boardLayout"
import { handleOf, scrollable } from "../app/utils/boardPainter"
import { creditMarkdown, type CreditRow, creditRows, extraRows, isSdk } from "../app/utils/credits"
import { signedDistance } from "../app/utils/sdf"
import { Library } from "../server/lib/library"
import { boardEntries, packBoard } from "../server/lib/projects/board"
import { MAX_BOARD_IMAGE, pngSize } from "../server/lib/projects/board/texture"
import { quote } from "../server/lib/projects/board/yaml"
import { listAssets, packAssets } from "../server/lib/unitypackage"
import type { Board, BoardGlyph } from "../shared/board"
import { roundedSlab } from "../shared/slab"
import { tempDir } from "./fixtures"

const png = (width: number, height: number) => {
	const head = Buffer.alloc(24)
	Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]).copy(head)
	head.writeUInt32BE(13, 8)
	head.write("IHDR", 12, "latin1")
	head.writeUInt32BE(width, 16)
	head.writeUInt32BE(height, 20)
	return head
}

it("選んだ商品とパッケージを Markdown にする", () => {
	const rows = creditRows({
		project: "p",
		products: [
			{
				productId: "a",
				name: "衣装 [限定]",
				shop: "架空の店",
				url: "https://booth.pm/ja/items/1?a=(b)",
				versions: ["1.0", "2.0"],
				credit: "required",
				condition: "",
			},
			{ productId: "b", name: "髪", shop: "", url: "", versions: [], credit: "free", condition: "" },
		],
		packages: [
			{
				name: "com.example.tool",
				displayName: "道具",
				version: "1.2.3",
				author: "架空の作者",
				url: "https://example.com/tool",
			},
			{ name: "com.vrchat.base", displayName: "SDK", version: "3.7.0", author: "", url: "" },
		],
		extras: [],
	})
	expect(rows.filter(isSdk).map((r) => r.key)).toEqual(["pkg:com.vrchat.base"])
	expect(creditMarkdown(rows.filter((r) => !isSdk(r)))).toBe(
		[
			"## 使用アセット",
			"",
			"- [衣装 \\[限定\\]](https://booth.pm/ja/items/1?a=%28b%29) / 架空の店（1.0 / 2.0）",
			"- 髪",
			"",
			"## 使用ツール",
			"",
			"- [道具](https://example.com/tool) / 架空の作者（1.2.3）",
			"",
		].join("\n"),
	)
	expect(creditMarkdown(rows.slice(2, 3))).toBe(
		"## 使用ツール\n\n- [道具](https://example.com/tool) / 架空の作者（1.2.3）\n",
	)
})

it("自由に記載した項目を「その他」に載せる", () => {
	const rows = extraRows([
		{ name: "波の音", by: "架空の作者", url: "https://example.com/wave" },
		{ name: "", by: "名前なし", url: "https://example.com/none" },
		{ name: "鐘の音", by: "", url: "example.com/bell" },
		{ name: "鐘の音", by: "", url: "" },
	])
	expect(new Set(rows.map((r) => r.key)).size).toBe(3)
	expect(creditMarkdown(rows)).toBe(
		"## その他\n\n- [波の音](https://example.com/wave) / 架空の作者\n- 鐘の音 example.com/bell\n- 鐘の音\n",
	)
	const { fixed, list } = layoutOf([row("衣装"), ...rows])
	expect(fixed.texts.map((t) => t.text)).toEqual(expect.arrayContaining(["使用アセット", "その他", "3"]))
	expect(list.texts.map((t) => t.text)).toEqual(expect.arrayContaining(["波の音", "https://example.com/wave"]))
})

it("送られた画像を検証する", () => {
	expect(pngSize(png(1600, 900))).toEqual({ width: 1600, height: 900 })
	expect(() => pngSize(Buffer.from("not a png at all, not at all"))).toThrow("PNG")
	expect(() => pngSize(png(5000, 10))).toThrow("範囲外")
	expect(() => pngSize(png(0, 10))).toThrow("範囲外")
	expect(() => pngSize(Buffer.concat([png(10, 10), Buffer.alloc(MAX_BOARD_IMAGE)]))).toThrow("大きすぎ")
})

const COLORS = { back: "#212121", text: "#e4e4e2" }
const row = (name: string, url = ""): CreditRow => ({
	key: name,
	kind: "asset",
	name,
	by: "架空の店",
	version: "1.0",
	url,
	credit: null,
	condition: "",
})
const layoutOf = (rows: CreditRow[], title = "架空のワールド") => layoutBoard(title, rows, COLORS, () => 1)

function boardOf(rows: CreditRow[]): Board {
	const image = png(1024, 1024).toString("base64")
	const font = { png: image, size: 64, padding: 8, glyphs: [[65, 9, 9, 40, 45, 1, 45, 44]] as BoardGlyph[] }
	return { layout: layoutOf(rows), mark: image, round: image, fonts: { regular: font, bold: font } }
}

it("長い名前は折り返し、入りきらない分を省略する", () => {
	const wide = () => 1
	expect(wrapText("あいうえお", 5, 2, wide)).toEqual(["あいうえお"])
	expect(wrapText("あいうえおか", 5, 2, wide)).toEqual(["あいうえお", "か"])
	expect(wrapText("あいうえおかきくけこさ", 5, 2, wide)).toEqual(["あいうえお", "かきくけ…"])
	expect(wrapText("long word here", 9, 2, wide)).toEqual(["long word", "here"])
	expect(wrapText("あ", 0, 3, wide)).toEqual(["あ"])
	expect(wrapText("", 5, 2, wide)).toEqual([])
})

it("ボードに商品名とショップ名と URL を並べ、多いときだけスクロールさせる", () => {
	const url = "https://booth.pm/ja/items/1"
	const few = layoutOf([row("衣装", url)])
	expect(few.list.texts.map((t) => t.text)).toEqual(["使用アセット", "1.0", "衣装", "架空の店", url])
	expect(scrollable(few)).toBe(false)
	const many = layoutOf(Array.from({ length: 30 }, (_, i) => row(`衣装${i}`, url)))
	expect(scrollable(many)).toBe(true)
	const last = many.list.texts.at(-1)!
	expect(last.y + last.height).toBeLessThan(many.length)
	expect(handleOf(many, 0).y).toBe(many.bar.y)
	const end = handleOf(many, 1)
	expect(end.y + end.height).toBeCloseTo(many.bar.y + many.bar.height)
})

it("文字の画像を重ならずに並べる", () => {
	const sizes = Array.from({ length: 40 }, (_, i) => ({ width: 10 + (i % 7), height: 12 + (i % 5) }))
	const spots = packShelves(sizes, 100)!
	const boxes = spots.map(([x, y], i) => ({ x, y, ...sizes[i]! }))
	expect(boxes.every((b) => b.x + b.width <= 100 && b.y + b.height <= 100)).toBe(true)
	const hits = boxes.flatMap((a, i) =>
		boxes
			.slice(i + 1)
			.filter((b) => a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height),
	)
	expect(hits).toEqual([])
	expect(packShelves(sizes, 30)).toBeNull()
})

it("フォントの収録範囲を読み取る", () => {
	expect(parseRanges("U+0-FF, U+131, u+30??")).toEqual([
		[0, 0xff],
		[0x131, 0x131],
		[0x3000, 0x30ff],
	])
})

it("輪郭までの距離を内側は負、外側は正で求める", () => {
	const side = 11
	const coverage = Array.from({ length: side * side }, (_, i) => {
		const [x, y] = [i % side, Math.floor(i / side)]
		return x >= 3 && x <= 7 && y >= 3 && y <= 7 ? 255 : 0
	})
	const far = signedDistance(coverage, side, side)
	expect(far[5 * side + 5]).toBeCloseTo(-3)
	expect(far[5 * side]).toBeCloseTo(3)
	expect(far[0]).toBeCloseTo(Math.hypot(3, 3))
})

it("ボードの本体は面がすべて外を向く", () => {
	for (const [near, far] of [
		[0.004, 0.034],
		[-0.004, -0.034],
	] as const) {
		const { positions, normals, triangles } = roundedSlab(2, 1.25, 0.05, near, far)
		const at = (list: number[], i: number) => list.slice(i * 3, i * 3 + 3) as [number, number, number]
		for (let i = 0; i < triangles.length; i += 3) {
			const [a, b, c] = triangles.slice(i, i + 3).map((v) => at(positions, v)) as [number[], number[], number[]]
			const [u, v] = [b.map((n, k) => n - a[k]!), c.map((n, k) => n - a[k]!)] as [number[], number[]]
			const cross = [0, 1, 2].map((k) => u[(k + 1) % 3]! * v[(k + 2) % 3]! - u[(k + 2) % 3]! * v[(k + 1) % 3]!)
			const facing = at(normals, triangles[i]!).reduce((sum, n, k) => sum + n * cross[k]!, 0)
			expect(facing).toBeGreaterThanOrEqual(0)
		}
	}
})

it("ボードの unitypackage を毎回同じ GUID で作り、足りない TextMesh Pro の素材を加える", async () => {
	const lib = new Library(tempDir())
	const root = tempDir()
	try {
		const project = { id: "x", name: "ワールド:試験", path: root }
		const board = boardOf([row('衣装 <b>"限定"', "https://booth.pm/ja/items/1")])
		await expect(packBoard(lib, project, board)).rejects.toThrow("TextMesh Pro")
		const resources = join(root, "Library/PackageCache/com.unity.textmeshpro@3.0.6/Package Resources")
		mkdirSync(resources, { recursive: true })
		const shader = "Assets/TextMesh Pro/Shaders/TMP_SDF-Mobile.shader"
		await packAssets(
			[{ guid: "f".repeat(32), pathname: shader, meta: null, source: Buffer.from("s") }],
			join(resources, "TMP Essential Resources.unitypackage"),
		)
		const list = async () => listAssets(createReadStream(await packBoard(lib, project, board)))
		expect((await list()).map((a) => a.path)).toContain(shader)
		mkdirSync(join(root, "Assets/TextMesh Pro/Shaders"), { recursive: true })
		writeFileSync(join(root, shader), "s")
		const first = await list()
		expect(first.map((a) => a.path.replace("Assets/Avatance/Credits/ワールド_試験/", ""))).toEqual([
			"Fonts/Regular Atlas.png",
			"Fonts/Regular.asset",
			"Fonts/SemiBold Atlas.png",
			"Fonts/SemiBold.asset",
			"Fonts/OFL.txt",
			"Mark.png",
			"Round.png",
			"Board.asset",
			"Board.mat",
			"CreditBoard.prefab",
		])
		expect(await list()).toEqual(first)
	} finally {
		lib.close()
		rmSync(lib.dataDir, { recursive: true, force: true })
		rmSync(root, { recursive: true, force: true })
	}
})

it("prefab の参照がすべてつながり、ワールド用の SDK があるときだけ操作の部品を付ける", () => {
	const board = boardOf([row('衣装 <b>"限定"', "https://booth.pm/ja/items/1")])
	const source = (shape: boolean) => {
		const entries = boardEntries("x", "Assets/X", board, shape)
		return { entries, prefab: String(entries.at(-1)!.source) }
	}
	const { entries, prefab } = source(true)
	const ids = [...prefab.matchAll(/^--- !u!\d+ &(\d+)$/gm)].map((m) => m[1])
	expect(new Set(ids).size).toBe(ids.length)
	const used = [...prefab.matchAll(/\{fileID: (\d+)\}/g)].map((m) => m[1]).filter((id) => id !== "0")
	expect(used.filter((id) => !ids.includes(id))).toEqual([])
	const own = new Set(entries.map((e) => e.guid))
	for (const [, guid] of prefab.matchAll(/guid: (\w+), type: [23]\}\n(?!  m_Name)/g)) expect(own).toContain(guid)
	expect(prefab).toContain('m_text: "\\u8863\\u88C5 <b>\\"\\u9650\\u5B9A\\""')
	expect(prefab).toContain("AllowFocusView: 1")
	expect(source(false).prefab).not.toContain("AllowFocusView")
})

it("文字列を YAML で読める形にする", () => {
	expect(quote("a: b\n#")).toBe('"a: b\\n#"')
	expect(quote("髪😀")).toBe('"\\u9AEA\\U0001F600"')
})

it("配色から板の色を決める", () => {
	expect(mixColor("#000000", "#ffffff", 0.5)).toBe("#808080")
	expect(boardPalette(COLORS)).toMatchObject({ ...COLORS, rail: "#191919" })
	expect(boardPalette({ back: "#fcfcfb", text: "#1d1d1b" }).rail).toBe("#efefee")
	expect(isBoardColors({ back: "#123abc", text: "#ffffff" })).toBe(true)
	expect(isBoardColors({ back: "red", text: "#ffffff" })).toBe(false)
	expect(isBoardColors(null)).toBe(false)
})

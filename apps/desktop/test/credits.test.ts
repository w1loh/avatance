import { createReadStream, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs"
import { join } from "node:path"
import { expect, it } from "vitest"
import { boardPalette, isBoardColors, mixColor } from "../app/utils/boardColors"
import { creditMarkdown, creditRows, isSdk } from "../app/utils/credits"
import { Library } from "../server/lib/library"
import { boardShader, MAX_BOARD_BYTES, packBoard, pngSize } from "../server/lib/projects/board"
import { material } from "../server/lib/projects/board-yaml"
import { extractAssets, listAssets } from "../server/lib/unitypackage"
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
			{ name: "com.example.tool", displayName: "道具", version: "1.2.3", author: "架空の作者" },
			{ name: "com.vrchat.base", displayName: "SDK", version: "3.7.0", author: "" },
		],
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
			"- 道具 / 架空の作者（1.2.3）",
			"",
		].join("\n"),
	)
	expect(creditMarkdown(rows.slice(2, 3))).toBe("## 使用ツール\n\n- 道具 / 架空の作者（1.2.3）\n")
})

it("送られた画像を検証する", () => {
	expect(pngSize(png(1600, 900))).toEqual({ width: 1600, height: 900 })
	expect(() => pngSize(Buffer.from("not a png at all, not at all"))).toThrow("PNG")
	expect(() => pngSize(png(5000, 10))).toThrow("範囲外")
	expect(() => pngSize(png(0, 10))).toThrow("範囲外")
	expect(() => pngSize(Buffer.concat([png(10, 10), Buffer.alloc(MAX_BOARD_BYTES)]))).toThrow("大きすぎ")
})

it("板の unitypackage を毎回同じ GUID で作る", async () => {
	const lib = new Library(tempDir())
	try {
		const project = { id: "x", name: "ワールド:試験", path: lib.dataDir }
		const list = async () => listAssets(createReadStream(await packBoard(lib, project, png(1600, 800))))
		const first = await list()
		expect(first.map((a) => a.path)).toEqual([
			"Assets/Avatance/Credits/ワールド_試験/Credits.png",
			"Assets/Avatance/Credits/ワールド_試験/Credits.mat",
			"Assets/Avatance/Credits/ワールド_試験/Credits.prefab",
		])
		expect(first.every((a) => /^[0-9a-f]{32}$/.test(a.guid))).toBe(true)
		expect(await list()).toEqual(first)
		const dir = tempDir()
		const assets = await extractAssets(createReadStream(await packBoard(lib, project, png(1600, 800))), dir, "b")
		const meta = readFileSync(assets.find((a) => a.pathname.endsWith(".png"))!.metaFile!, "utf8")
		expect(meta).toContain(`guid: ${first[0]!.guid}\nTextureImporter:`)
		expect(meta).toMatch(/^  textureType: 0$/m)
		expect(meta).toMatch(/^  textureShape: 1$/m)
		rmSync(dir, { recursive: true, force: true })
	} finally {
		lib.close()
		rmSync(lib.dataDir, { recursive: true, force: true })
	}
})

it("プロジェクトに lilToon があれば板に使う", async () => {
	const root = tempDir()
	try {
		expect(await boardShader(root)).toMatchObject({ floats: [] })
		mkdirSync(join(root, "Packages/jp.lilxyzw.liltoon/Shader"), { recursive: true })
		writeFileSync(
			join(root, "Packages/jp.lilxyzw.liltoon/Shader/lts.shader.meta"),
			"fileFormatVersion: 2\nguid: df12117ecd77c31469c224178886498e\n",
		)
		const shader = await boardShader(root)
		expect(shader).toEqual({
			ref: "{fileID: 4800000, guid: df12117ecd77c31469c224178886498e, type: 3}",
			floats: [["_AsUnlit", 1]],
		})
		expect(material(shader, "a".repeat(32))).toContain("    m_Floats:\n    - _AsUnlit: 1\n    m_Colors: []")
		expect(material({ ref: "x", floats: [] }, "a".repeat(32))).toContain("    m_Floats: []\n")
	} finally {
		rmSync(root, { recursive: true, force: true })
	}
})

it("配色から板の色を決める", () => {
	expect(mixColor("#000000", "#ffffff", 0.5)).toBe("#808080")
	expect(boardPalette({ back: "#000000", text: "#ffffff" })).toEqual({
		back: "#000000",
		text: "#ffffff",
		sub: "#9e9e9e",
		line: "#2e2e2e",
	})
	expect(isBoardColors({ back: "#123abc", text: "#ffffff" })).toBe(true)
	expect(isBoardColors({ back: "red", text: "#ffffff" })).toBe(false)
	expect(isBoardColors(null)).toBe(false)
})

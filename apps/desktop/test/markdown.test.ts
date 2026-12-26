import { describe, expect, it } from "vitest"
import { Fragment, h } from "vue"
import { renderToString } from "vue/server-renderer"
import { looksMarkdown, siblingPath } from "../app/utils/documents"
import { parseMarkdown } from "../app/utils/lexer"
import { markdownNodes } from "../app/utils/markdown"

const html = async (text: string, indented = true) =>
	(
		await renderToString(
			h(
				Fragment,
				markdownNodes(parseMarkdown(text, indented), {
					diagram: (code) => h("figure", code),
					image: (href) =>
						siblingPath("説明/readme.md", href) ? `/view/${siblingPath("説明/readme.md", href)}` : null,
					open: () => {},
				}),
			),
		)
	).replaceAll(/<!--.*?-->/g, "")

describe("Markdown の判定", () => {
	it("拡張子が md のものは常に Markdown として扱う", () => {
		expect(looksMarkdown("README.md", "ただの文章")).toBe(true)
		expect(looksMarkdown("README.md", "あ".repeat(200_001))).toBe(false)
	})
	it.each([
		["見出しが複数", "# 商品名\n\n説明\n\n## 導入方法\n説明"],
		["見出しと箇条書き", "# 商品名\r\n\r\n- 一つ目\r\n- 二つ目"],
		["表", "| 項目 | 内容 |\n|---|---|\n| 形式 | FBX |"],
		["コードブロック", "```mermaid\nflowchart LR\nA-->B\n```"],
	])("txt でも%sがあれば Markdown として扱う", (_, text) => {
		expect(looksMarkdown("readme.txt", text)).toBe(true)
	})
	it.each([
		["記号による見出し", "■導入方法\n・Unity を開く\n・配置する\n\n----------\n□利用規約\n1. 再配布の禁止"],
		["ハイフンの箇条書きのみ", "- 一つ目\n- 二つ目\n\nhttps://example.com"],
		["井桁の罫線", "##########\n# 利用規約 #\n##########\n本文"],
		["タグ", "#VRChat #アバター"],
	])("%sの txt は原文のまま扱う", (_, text) => {
		expect(looksMarkdown("readme.txt", text)).toBe(false)
	})
})

describe("Markdown の表示", () => {
	it("見出し、改行、一覧、表、図を組み立てる", async () => {
		const out = await html(
			"# 題名\n\n一行目\n**二行目**\n\n1. a\n2. b\n\n- [x] 済\n\n|a|b|\n|-|-:|\n|1|2|\n\n```mermaid\nflowchart LR\n```",
		)
		for (const part of [
			"<h1>題名</h1>",
			"一行目<br><strong>二行目</strong>",
			'<ol><li class="">a</li>',
			"checked",
			'<td style="text-align:right;">2</td>',
			"<figure>flowchart LR</figure>",
		])
			expect(out).toContain(part)
	})
	it("HTML を要素として扱わない", async () => {
		const out = await html(
			'<script>alert(1)</script>\n\n<img src=x onerror="alert(1)">\n\n文<b onclick="x()">字</b><br>&lt;i&gt;\n\n`<u>`',
		)
		expect(out).not.toMatch(/<(script|img|b|i|u)\b|onerror|onclick/)
		expect(out).not.toContain("alert")
		expect(await html("<details><summary>履歴</summary>初回</details>")).toContain("履歴\n初回")
		expect(out).toContain("文字<br>&lt;i&gt;")
	})
	it("https 以外のリンクと外部の画像を読み込まない", async () => {
		const out = await html(
			"[a](javascript:alert(1)) [b](file:///c:/x) [c](https://example.com) ![d](https://example.com/d.png) ![e](../画像/e.png)",
		)
		expect(out).not.toMatch(/href="(?!https:)/)
		expect(out.match(/<img/g)).toHaveLength(1)
		expect(out).toContain('src="/view/画像/e.png"')
	})
	it("txt の字下げをコードとして扱わない", async () => {
		expect(await html("# a\n\n    字下げ", false)).not.toContain("<pre>")
		expect(await html("# a\n\n    code", true)).toContain("<pre>")
	})
	it("深い入れ子でも止まらない", async () => {
		expect(await html(`${"> ".repeat(60)}終わり`)).toContain("終わり")
	})
	it("同じ記号が続いても判定が遅くならない", () => {
		const start = performance.now()
		for (const unit of ["|", "[", "[a](", "```", "<a", "-", "|\n", "**a"])
			looksMarkdown("a.txt", unit.repeat(200_000 / unit.length))
		looksMarkdown("a.txt", `|\n${" ".repeat(199_000)}x`)
		expect(performance.now() - start).toBeLessThan(1000)
	})
	it("ZIP の外を指す画像を除外する", () => {
		expect(siblingPath("a/readme.md", "../../x.png")).toBeNull()
		expect(siblingPath("a/readme.md", "//example.com/x.png")).toBeNull()
		expect(siblingPath("a/readme.md", "./img/x%20y.png")).toBe("a/img/x y.png")
	})
})

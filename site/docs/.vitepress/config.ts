import { createHash } from "node:crypto"
import { fileURLToPath } from "node:url"
import { render } from "pele"
import { defineConfig } from "vitepress"
import { sidebar } from "./pages"
import { latestRelease } from "./release"

const root = fileURLToPath(new URL("..", import.meta.url))
const base = `${(process.env.SITE_BASE ?? "").replace(/\/$/, "")}/`
const origin = process.env.SITE_ORIGIN ?? ""
const repository = process.env.SITE_REPOSITORY ? `https://github.com/${process.env.SITE_REPOSITORY}` : ""
const release = await latestRelease(process.env.SITE_REPOSITORY ?? "", process.env.GITHUB_TOKEN)
const description = "BOOTH などで購入した VRChat 向け素材を整理し、VCC・ALCOM から導入可能にする Windows 用アプリです。"

function diagram(code: string) {
	const id = createHash("sha256").update(code).digest("hex").slice(0, 8)
	const { svg, width } = render(code, {
		fontFamily: "Poppins, 'M PLUS 2 Variable', sans-serif",
		idPrefix: `d${id}-`,
		config: { flowchart: { wrappingWidth: 320 }, sequence: { mirrorActors: false } },
	})
	return `<figure class="mermaid-figure" style="--w: ${width}px" v-pre>${svg}</figure>`
}

export default defineConfig({
	lang: "ja",
	title: "Avatance",
	description,
	base,
	cleanUrls: true,
	head: [
		["link", { rel: "icon", type: "image/svg+xml", href: `${base}icon.svg` }],
		["meta", { property: "og:title", content: "Avatance（アバタンス）" }],
		["meta", { property: "og:description", content: description }],
		["meta", { property: "og:type", content: "website" }],
		...(origin
			? ([
					["meta", { property: "og:image", content: `${origin}${base}og.png` }],
					["meta", { name: "twitter:card", content: "summary_large_image" }],
				] as [string, Record<string, string>][])
			: []),
	],
	markdown: {
		config(md) {
			const fence = md.renderer.rules.fence!
			md.renderer.rules.fence = (tokens, index, ...rest) => {
				const { info, content } = tokens[index]!
				return info.trim() === "mermaid" ? diagram(content) : fence(tokens, index, ...rest)
			}
		},
		anchor: {
			slugify: (text) =>
				text
					.normalize("NFC")
					.trim()
					.toLowerCase()
					.replace(/[\s「」、。・（）()]+/g, "-")
					.replace(/^-+|-+$/g, ""),
		},
	},
	themeConfig: {
		repository,
		release,
		nav: [
			{ text: "使用方法", link: "/guide/quickstart", activeMatch: "^/guide/" },
			{ text: "販売者向け", link: "/seller/quickstart", activeMatch: "^/seller/" },
			{ text: "技術仕様", link: "/spec/", activeMatch: "^/spec/" },
			{ text: "資料", link: "/reference/faq", activeMatch: "^/reference/" },
			...(repository ? [{ text: "GitHub", link: repository }] : []),
		],
		sidebar: sidebar(root),
		outline: { label: "このページの内容", level: [2, 3] },
		docFooter: { prev: "前のページ", next: "次のページ" },
		darkModeSwitchLabel: "外観",
		lightModeSwitchTitle: "ライトに切替",
		darkModeSwitchTitle: "ダークに切替",
		sidebarMenuLabel: "目次",
		returnToTopLabel: "先頭へ",
		skipToContentLabel: "本文へ移動",
		externalLinkIcon: true,
		notFound: {
			title: "ページが見つかりません",
			quote: "移動または削除された可能性があります。",
			linkLabel: "最初のページへ",
			linkText: "最初のページへ",
		},
		search: {
			provider: "local",
			options: {
				translations: {
					button: { buttonText: "検索", buttonAriaLabel: "検索" },
					modal: {
						displayDetails: "詳細を表示",
						resetButtonTitle: "消去",
						backButtonTitle: "閉じる",
						noResultsText: "一致する項目がありません:",
						footer: { selectText: "開く", navigateText: "移動", closeText: "閉じる" },
					},
				},
				miniSearch: {
					options: {
						tokenize: (text: string) =>
							[...new Intl.Segmenter("ja", { granularity: "word" }).segment(text.normalize("NFKC"))]
								.filter((s) => s.isWordLike)
								.map((s) => s.segment),
					},
				},
			},
		},
	},
})

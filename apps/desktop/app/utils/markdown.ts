import type { Token, Tokens } from "marked"
import { h, type VNodeChild } from "vue"

export interface MarkdownParts {
	diagram: (code: string) => VNodeChild
	image: (href: string) => string | null
	open: (url: string) => void
}

const MAX_DEPTH = 24
const ENTITIES: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: "\u00a0" }

const decode = (text: string) =>
	text.replace(/&(?:#(\d{1,7})|#x([\da-f]{1,6})|([a-z]+));/gi, (whole, decimal, hex, name) => {
		if (name) return ENTITIES[name] ?? whole
		const code = decimal ? Number(decimal) : Number.parseInt(hex, 16)
		return code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : whole
	})
const strip = (html: string) =>
	decode(
		html
			.replace(/<!--[\s\S]*?(-->|$)/g, "")
			.replace(/<(script|style)\b[\s\S]*?(<\/\1>|$)/gi, "")
			.replace(/<br\s*\/?>|<\/(p|div|summary|li|tr|h[1-6])>/gi, "\n")
			.replace(/<\/?[a-z][^<>]*>/gi, ""),
	).trim()
const isWeb = (href: string) => URL.parse(href)?.protocol === "https:"

const link = (href: string, children: VNodeChild[], open: MarkdownParts["open"]) =>
	isWeb(href)
		? h(
				"a",
				{
					href,
					title: href,
					rel: "noreferrer",
					onClick: (event: MouseEvent) => {
						event.preventDefault()
						open(href)
					},
				},
				children,
			)
		: h("span", { title: href }, children)

export function markdownNodes(tokens: Token[], parts: MarkdownParts, depth = 0): VNodeChild[] {
	const inner = (token: Token): VNodeChild[] => {
		const { tokens: children } = token as Tokens.Generic
		if (!children?.length) return [decode((token as Tokens.Text).text ?? "")]
		return depth < MAX_DEPTH ? markdownNodes(children, parts, depth + 1) : [token.raw]
	}
	const cells = (tag: "th" | "td", row: Tokens.TableCell[]) =>
		h(
			"tr",
			row.map((cell) =>
				h(
					tag,
					{ style: cell.align ? { textAlign: cell.align } : undefined },
					markdownNodes(cell.tokens, parts, depth + 1),
				),
			),
		)

	return tokens.map((token): VNodeChild => {
		switch (token.type) {
			case "space":
			case "def":
				return null
			case "heading":
				return h(`h${(token as Tokens.Heading).depth}`, inner(token))
			case "paragraph":
				return h("p", inner(token))
			case "blockquote":
				return h("blockquote", inner(token))
			case "strong":
			case "em":
			case "del":
				return h(token.type, inner(token))
			case "hr":
			case "br":
				return h(token.type)
			case "codespan":
				return h("code", (token as Tokens.Codespan).text)
			case "code": {
				const { lang, text } = token as Tokens.Code
				return lang?.trim().toLowerCase() === "mermaid" ? parts.diagram(text) : h("pre", h("code", text))
			}
			case "list": {
				const { ordered, start, items } = token as Tokens.List
				return h(
					ordered ? "ol" : "ul",
					{ start: ordered && start !== 1 ? start : undefined },
					items.map((item) => h("li", { class: item.task ? "task" : undefined }, inner(item))),
				)
			}
			case "checkbox":
				return h("input", { type: "checkbox", checked: (token as Tokens.Checkbox).checked, disabled: true })
			case "table": {
				const { header, rows } = token as Tokens.Table
				return h("div", { class: "table" }, [
					h("table", [
						h("thead", cells("th", header)),
						h(
							"tbody",
							rows.map((row) => cells("td", row)),
						),
					]),
				])
			}
			case "link":
				return link((token as Tokens.Link).href, inner(token), parts.open)
			case "image": {
				const { href, text } = token as Tokens.Image
				const src = parts.image(href)
				return src
					? h("img", { src, alt: text, loading: "lazy" })
					: link(href, [decode(text) || href], parts.open)
			}
			case "html": {
				const { block, text } = token as Tokens.HTML
				if (!block) return /^<br\s*\/?>$/i.test(text.trim()) ? h("br") : null
				const rest = strip(text)
				return rest ? h("p", { class: "plain" }, rest) : null
			}
			case "escape":
				return (token as Tokens.Escape).text
			default:
				return inner(token)
		}
	})
}

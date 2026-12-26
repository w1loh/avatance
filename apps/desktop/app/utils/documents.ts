import { extensionOf, IMAGE_TYPES } from "../../shared/types"

const LIMIT = 200_000
const FENCE = /^ {0,3}(```|~~~)[^\n]*\n[\s\S]*?^ {0,3}\1/m
const RULE = /^\|?[ \t]*:?-{3,}:?[ \t]*(\|[ \t]*:?-{3,}:?[ \t]*)+\|?$/
const HEADING = /^#{1,6} +\S/gm
const MARKS = [/\*\*[^\s*][^*\n]*\*\*/, /\[[^[\]\n]+\]\([^()\s]+\)/, /^ *[-*+] +\S/m, /^> *\S/m, /`[^`\n]+`/]

export const isViewable = (path: string) => Object.hasOwn(IMAGE_TYPES, extensionOf(path))
export const isMarkdownFile = (path: string) => extensionOf(path) === "md"
export const rawUrl = (hash: string, path: string) => `/api/files/${hash}/raw?path=${encodeURIComponent(path)}`
export const viewUrl = (hash: string, path: string) => `${rawUrl(hash, path)}&view=1`

const hasTable = (text: string) => {
	const lines = text.split("\n")
	return lines.some((line, i) => i > 0 && lines[i - 1]!.includes("|") && RULE.test(line.trim()))
}

export function looksMarkdown(name: string, source: string): boolean {
	if (source.length > LIMIT) return false
	if (isMarkdownFile(name)) return true
	if (extensionOf(name) !== "txt") return false
	const text = source.replaceAll("\r\n", "\n")
	if (FENCE.test(text) || hasTable(text)) return true
	const headings = text.match(HEADING)?.length ?? 0
	const marks = MARKS.filter((mark) => mark.test(text)).length
	return headings > 1 || (headings === 1 && marks > 0)
}

export function siblingPath(from: string, href: string): string | null {
	if (/^([a-z][a-z\d+.-]*:|\/\/|#)/i.test(href)) return null
	let path: string
	try {
		path = decodeURIComponent(href.replace(/[?#].*$/, ""))
	} catch {
		return null
	}
	const parts = path.startsWith("/") ? [] : from.split("/").slice(0, -1)
	for (const part of path.split(/[/\\]/)) {
		if (part === "..") {
			if (!parts.length) return null
			parts.pop()
		} else if (part && part !== ".") parts.push(part)
	}
	return parts.join("/") || null
}

import type { Token } from "marked"
import { parseMarkdown } from "../utils/lexer"

export interface MarkdownRequest {
	source: string
	indented: boolean
}

self.onmessage = ({ data }: MessageEvent<MarkdownRequest>) => {
	let tokens: Token[] | null = null
	try {
		tokens = parseMarkdown(data.source, data.indented)
	} catch {}
	self.postMessage(tokens)
}

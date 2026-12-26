import { Marked, type Token } from "marked"

const markdown = new Marked({ gfm: true, breaks: true })
const plain = new Marked({ gfm: true, breaks: true, tokenizer: { code: () => undefined } })

export const parseMarkdown = (source: string, indented: boolean): Token[] => (indented ? markdown : plain).lexer(source)

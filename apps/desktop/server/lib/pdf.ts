import { inflateSync } from "node:zlib"

export interface TextLine {
	text: string
	colored: boolean
}

interface PdfObject {
	dict: string
	data?: Buffer
}

type Token = { op: string } | { num: number } | { name: string } | { str: Buffer } | { arr: Token[] }

const STREAM_LIMIT = 8 * 1024 * 1024
const PAGE_LIMIT = 50
const OBJECT_LIMIT = 20_000
const TEXT_LIMIT = 200_000

function readObjects(buffer: Buffer): Map<number, PdfObject> {
	const text = buffer.toString("latin1")
	const found = new Map<number, PdfObject>()
	const head = /(\d+) \d+ obj\b/g
	let match: RegExpExecArray | null
	while ((match = head.exec(text)) && found.size < OBJECT_LIMIT) {
		const id = Number(match[1])
		const start = match.index + match[0].length
		const end = text.indexOf("endobj", start)
		const stream = text.indexOf("stream", start)
		if (stream !== -1 && (end === -1 || stream < end)) {
			const dict = text.slice(start, stream)
			let data = stream + 6
			if (text[data] === "\r") data++
			if (text[data] === "\n") data++
			const length = /\/Length (\d+)(?! \d+ R)/.exec(dict)
			const stop = length ? data + Number(length[1]) : text.indexOf("endstream", data)
			if (stop < data || stop > buffer.length) break
			if (!found.has(id)) found.set(id, { dict, data: buffer.subarray(data, stop) })
			const next = text.indexOf("endobj", stop)
			if (next === -1) break
			head.lastIndex = next + 6
		} else {
			if (end === -1) break
			if (!found.has(id)) found.set(id, { dict: text.slice(start, end) })
			head.lastIndex = end + 6
		}
	}
	return found
}

const refOf = (dict: string, key: string): number | undefined => {
	const match = new RegExp(`/${key}\\s+(\\d+) \\d+ R`).exec(dict)
	return match ? Number(match[1]) : undefined
}

const refsIn = (text: string): number[] => [...text.matchAll(/(\d+) \d+ R/g)].map((m) => Number(m[1]))

function decode(object: PdfObject | undefined): string {
	if (!object?.data) return ""
	if (/\/Filter\s*\[?\s*\/(?!FlateDecode\b)/.test(object.dict)) return ""
	const data = /\/FlateDecode\b/.test(object.dict)
		? inflateSync(object.data, { maxOutputLength: STREAM_LIMIT })
		: object.data
	return data.toString("latin1")
}

const utf16 = (hex: string): string => {
	const bytes = Buffer.from(hex.length % 2 ? `${hex}0` : hex, "hex")
	let out = ""
	for (let i = 0; i + 1 < bytes.length; i += 2) out += String.fromCharCode(bytes.readUInt16BE(i))
	return out
}

function toUnicode(source: string): Map<number, string> {
	const map = new Map<number, string>()
	for (const [, block] of source.matchAll(/beginbfchar([^]*?)endbfchar/g))
		for (const [, from, to] of block!.matchAll(/<([0-9a-fA-F]+)>\s*<([0-9a-fA-F]*)>/g))
			map.set(parseInt(from!, 16), utf16(to!))
	for (const [, block] of source.matchAll(/beginbfrange([^]*?)endbfrange/g))
		for (const [, low, high, target] of block!.matchAll(
			/<([0-9a-fA-F]+)>\s*<([0-9a-fA-F]+)>\s*(<[0-9a-fA-F]*>|\[[^\]]*\])/g,
		)) {
			const from = parseInt(low!, 16)
			const count = Math.min(parseInt(high!, 16) - from + 1, 0x10000)
			if (target!.startsWith("[")) {
				const list = [...target!.matchAll(/<([0-9a-fA-F]*)>/g)].map((m) => utf16(m[1]!))
				list.slice(0, count).forEach((value, i) => map.set(from + i, value))
			} else {
				const base = utf16(target!.slice(1, -1))
				const last = base.charCodeAt(base.length - 1)
				for (let i = 0; i < count; i++) map.set(from + i, base.slice(0, -1) + String.fromCharCode(last + i))
			}
		}
	return map
}

const ESCAPES: Record<string, string> = { n: "\n", r: "\r", t: "\t", b: "\b", f: "\f" }

function tokenize(source: string): Token[] {
	const stack: Token[][] = [[]]
	const push = (token: Token) => stack.at(-1)!.push(token)
	const word = /[^\s()<>[\]{}/%]+|\/[^\s()<>[\]{}/%]*/y
	let i = 0
	while (i < source.length) {
		const c = source[i]!
		if (/\s/.test(c)) i++
		else if (c === "%") while (i < source.length && source[i] !== "\n" && source[i] !== "\r") i++
		else if (c === "(") {
			let depth = 1
			let value = ""
			i++
			while (i < source.length && depth) {
				const d = source[i]!
				if (d === "\\") {
					const e = source[i + 1] ?? ""
					value += ESCAPES[e] ?? e
					i += 2
					continue
				}
				if (d === "(") depth++
				else if (d === ")" && !--depth) break
				value += d
				i++
			}
			i++
			push({ str: Buffer.from(value, "latin1") })
		} else if (c === "<" && source[i + 1] === "<") {
			push({ op: "<<" })
			i += 2
		} else if (c === ">" && source[i + 1] === ">") {
			push({ op: ">>" })
			i += 2
		} else if (c === "<") {
			const end = source.indexOf(">", i)
			if (end === -1) break
			const hex = source.slice(i + 1, end).replace(/[^0-9a-fA-F]/g, "")
			push({ str: Buffer.from(hex.length % 2 ? `${hex}0` : hex, "hex") })
			i = end + 1
		} else if (c === "[") {
			stack.push([])
			i++
		} else if (c === "]") {
			const arr = stack.length > 1 ? stack.pop()! : []
			push({ arr })
			i++
		} else {
			word.lastIndex = i
			const found = word.exec(source)
			if (!found) {
				i++
				continue
			}
			const value = found[0]
			i += value.length
			if (value.startsWith("/")) push({ name: value.slice(1) })
			else if (/^[+-]?(\d+\.?\d*|\.\d+)$/.test(value)) push({ num: Number(value) })
			else push({ op: value })
		}
	}
	return stack[0]!
}

export function pdfLines(buffer: Buffer): TextLine[] {
	const objects = readObjects(buffer)
	const fonts = new Map<number, Map<number, string>>()
	const fontOf = (id: number | undefined) => {
		if (id === undefined) return new Map<number, string>()
		if (!fonts.has(id)) {
			const unicode = refOf(objects.get(id)?.dict ?? "", "ToUnicode")
			fonts.set(id, unicode === undefined ? new Map() : toUnicode(decode(objects.get(unicode))))
		}
		return fonts.get(id)!
	}
	const pages: PdfObject[] = []
	const visit = (id: number | undefined, depth: number) => {
		const node = id === undefined ? undefined : objects.get(id)
		if (!node || depth > 20 || pages.length >= PAGE_LIMIT) return
		if (/\/Type\s*\/Pages\b/.test(node.dict))
			for (const kid of refsIn(/\/Kids\s*\[([^\]]*)\]/.exec(node.dict)?.[1] ?? "")) visit(kid, depth + 1)
		else if (/\/Type\s*\/Page\b/.test(node.dict)) pages.push(node)
	}
	const catalog = [...objects.values()].find((o) => /\/Type\s*\/Catalog\b/.test(o.dict))
	visit(catalog && refOf(catalog.dict, "Pages"), 0)

	const lines: TextLine[] = []
	let size = 0
	for (const page of pages) {
		const resources = refOf(page.dict, "Resources")
		const dict = resources === undefined ? page.dict : (objects.get(resources)?.dict ?? "")
		const named = new Map(
			[...(/\/Font\s*<<([^>]*)>>/.exec(dict)?.[1] ?? "").matchAll(/\/([^\s/]+)\s+(\d+) \d+ R/g)].map((m) => [
				m[1]!,
				Number(m[2]),
			]),
		)
		const contents = /\/Contents\s*(\[[^\]]*\]|\d+ \d+ R)/.exec(page.dict)?.[1] ?? ""
		const source = refsIn(contents)
			.map((id) => decode(objects.get(id)))
			.join("\n")
		let font = new Map<number, string>()
		let colored = false
		let y: number | null = null
		const saved: boolean[] = []
		let current: (TextLine & { y: number | null }) | null = null
		const show = (bytes: Buffer) => {
			let value = ""
			for (let i = 0; i + 1 < bytes.length; i += 2) value += font.get(bytes.readUInt16BE(i)) ?? ""
			if (!value || size > TEXT_LIMIT) return
			size += value.length
			if (current && current.y === y && current.colored === colored) current.text += value
			else {
				current = { text: value, colored, y }
				lines.push(current)
			}
		}
		let args: Token[] = []
		for (const token of tokenize(source)) {
			if (!("op" in token) || token.op === "<<" || token.op === ">>") {
				args.push(token)
				continue
			}
			const numbers = args.flatMap((a) => ("num" in a ? [a.num] : []))
			switch (token.op) {
				case "q":
					saved.push(colored)
					break
				case "Q":
					colored = saved.pop() ?? false
					break
				case "rg":
				case "sc":
				case "scn":
					colored = numbers.slice(-3).some((n) => n !== 0)
					break
				case "g":
					colored = false
					break
				case "Tf": {
					const name = args.find((a) => "name" in a)
					font = fontOf(name && "name" in name ? named.get(name.name) : undefined)
					break
				}
				case "Tm":
					y = numbers.at(-1) ?? y
					break
				case "Td":
				case "TD":
					if (numbers.at(-1)) y = (y ?? 0) + numbers.at(-1)!
					break
				case "T*":
					y = (y ?? 0) - 1
					break
				case "Tj":
				case "'":
				case '"': {
					const last = args.findLast((a) => "str" in a)
					if (last && "str" in last) show(last.str)
					break
				}
				case "TJ": {
					const last = args.findLast((a) => "arr" in a)
					if (last && "arr" in last) for (const part of last.arr) if ("str" in part) show(part.str)
					break
				}
			}
			args = []
		}
	}
	return lines.map(({ text, colored }) => ({ text, colored }))
}

const MASK = (1n << 63n) - 1n
export const REFERENCE = String.raw`\{fileID: (-?\d{1,20})(?:,\s+guid: ([0-9a-f]{32}))?[^{}]{0,200}\}`

export const toId = (value: string) => BigInt(value) & MASK
export const mixIds = (a: bigint, b: bigint) => (a ^ b) & MASK

export interface Reference {
	id: bigint
	guid?: string
}

export interface Block {
	type: string
	id: bigint
	body: string
	stripped: boolean
}

export function splitBlocks(text: string): Block[] {
	const heads = [...text.matchAll(/^--- !u!(\d+) &(-?\d{1,20})( stripped)?/gm)]
	return heads.map((head, i) => ({
		type: head[1]!,
		id: toId(head[2]!),
		stripped: !!head[3],
		body: text.slice(head.index, heads[i + 1]?.index),
	}))
}

export const blocks = (text: string) => splitBlocks(text).filter((block) => !block.stripped)

const references = (text: string): Reference[] =>
	[...text.matchAll(new RegExp(REFERENCE, "g"))].map(([, id, guid]) => ({ id: toId(id!), guid }))

export const reference = (body: string, key: string): Reference | undefined =>
	references(body.match(new RegExp(`^ *${key}: ${REFERENCE}`, "m"))?.[0] ?? "")[0]

export const list = (body: string, key: string): Reference[] =>
	references(body.match(new RegExp(`^ *${key}:\\r?\\n((?: *- \\{[^{}]*\\}\\r?\\n?)*)`, "m"))?.[1] ?? "")

export const off = (body: string, key: string) => new RegExp(`^ *${key}: 0 *\\r?$`, "m").test(body)

export function scalar(text: string): string {
	const value = text
		.trim()
		.replace(/\\\r?\n\s*\\?/g, "")
		.replace(/\s*\r?\n\s*/g, " ")
	if (/^'.*'$/.test(value)) return value.slice(1, -1).replaceAll("''", "'")
	if (!/^".*"$/.test(value)) return value
	try {
		return JSON.parse(value.replace(/\\x([0-9a-f]{2})/gi, "\\u00$1"))
	} catch {
		return value.slice(1, -1)
	}
}

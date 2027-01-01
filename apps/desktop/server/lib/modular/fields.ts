import { scalar } from "../../../shared/unity-clip"
import { REFERENCE, toId, type Reference } from "../../../shared/unity-yaml"

const MAX_LINES = 20_000
const MAX_ITEMS = 1024
const LINK = new RegExp(`^${REFERENCE}$`)
const PAIR = /^([^\s:{}"'][^:]*):(?: (.*))?$/
const OPEN = /^(?:"(?:[^"\\]|\\.)*|'(?:[^']|'')*)$/

export interface Link extends Reference {
	outer?: boolean
}
export interface Fields {
	values: Map<string, string>
	links: Map<string, Link>
}

const sizeOf = (path: string) => `${path}.Array.size`
const itemOf = (path: string, index: number) => `${path}.Array.data[${index}]`

export function readFields(body: string): Fields {
	const values = new Map<string, string>()
	const links = new Map<string, Link>()
	const open: { indent: number; path: string }[] = []
	let last = ""
	const set = (path: string, value: string) => {
		const [, id, guid] = value.match(LINK) ?? []
		if (id) links.set(path, { id: toId(id), guid })
		else values.set(path, value)
		last = path
	}
	const read = (indent: number, text: string) => {
		if (OPEN.test(values.get(last) ?? "")) return values.set(last, `${values.get(last)}\n${text}`)
		const isItem = text === "-" || text.startsWith("- ")
		while (open.length && open.at(-1)!.indent >= indent + Number(isItem)) open.pop()
		const above = open.at(-1)?.path ?? ""
		if (isItem) {
			const index = Number(values.get(sizeOf(above)) ?? 0)
			const path = itemOf(above, index)
			values.set(sizeOf(above), String(index + 1))
			open.push({ indent: indent + 1, path })
			const rest = text.slice(2)
			if (PAIR.test(rest)) read(indent + 2, rest)
			else set(path, rest)
			return
		}
		const [, key, value = ""] = text.match(PAIR) ?? []
		if (key === undefined) return values.set(last, `${values.get(last) ?? ""}\n${text}`)
		const path = above ? `${above}.${key}` : key
		set(path, value)
		open.push({ indent, path })
	}
	for (const line of body.split(/\r?\n/, MAX_LINES)) {
		const indent = line.search(/\S/)
		if (indent >= 2) read(indent, line.slice(indent))
	}
	return { values, links }
}

export const textAt = ({ values }: Fields, path: string) => scalar(values.get(path) ?? "")
export const numberAt = (fields: Fields, path: string) => Number(textAt(fields, path)) || 0
export const flagAt = (fields: Fields, path: string) => numberAt(fields, path) !== 0

const has = ({ values, links }: Fields, path: string) => values.has(path) || links.has(path)

export function itemsAt(fields: Fields, path: string): ((name: string) => string)[] {
	const count = Math.min(numberAt(fields, sizeOf(path)), MAX_ITEMS)
	return Array.from({ length: count }, (_, index) => (name: string) => {
		for (let at = index; at >= 0; at--) {
			const found = `${itemOf(path, at)}.${name}`
			if (has(fields, found)) return found
		}
		return `${itemOf(path, index)}.${name}`
	})
}

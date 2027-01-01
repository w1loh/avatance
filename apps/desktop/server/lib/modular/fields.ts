import { scalar } from "../../../shared/unity-clip"
import { REFERENCE, toId, type Reference } from "../../../shared/unity-yaml"

const MAX_LINES = 20_000
const MAX_ITEMS = 1024
const MAX_FIELDS = 20_000
const MAX_TEXT = 4096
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
	let isOpen = false
	const set = (path: string, value: string) => {
		const [, id, guid] = value.match(LINK) ?? []
		if (id) links.set(path, { id: toId(id), guid })
		else values.set(path, value)
		last = path
		isOpen = OPEN.test(value)
	}
	const extend = (text: string) => {
		const before = values.get(last) ?? ""
		if (before.length < MAX_TEXT) values.set(last, `${before}\n${text}`)
		isOpen = before.length < MAX_TEXT && OPEN.test(values.get(last)!)
	}
	const read = (indent: number, text: string) => {
		if (isOpen) return extend(text)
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
		if (key === undefined) return extend(text)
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

export const itemsAt = (fields: Fields, path: string): ((name: string) => string)[] =>
	Array.from(
		{ length: Math.min(numberAt(fields, sizeOf(path)), MAX_ITEMS) },
		(_, index) => (name: string) => `${itemOf(path, index)}.${name}`,
	)

export const countOf = ({ values, links }: Fields) => values.size + links.size

const within = <T>(map: Map<string, T>, item: string) =>
	[...map].flatMap(([path, value]) => (path.startsWith(item) ? [[path.slice(item.length), value] as const] : []))

export function resize(fields: Fields, path: string, wanted: number) {
	const size = Math.min(wanted, MAX_ITEMS)
	const before = numberAt(fields, sizeOf(path))
	fields.values.set(sizeOf(path), String(size))
	if (before < 1 || before >= size) return
	const last = itemOf(path, before - 1)
	const [values, links] = [within(fields.values, last), within(fields.links, last)]
	for (let index = before; index < size && countOf(fields) < MAX_FIELDS; index++) {
		const next = itemOf(path, index)
		for (const [name, value] of values) fields.values.set(next + name, value)
		for (const [name, link] of links) fields.links.set(next + name, link)
	}
}

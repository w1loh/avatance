import { reference, REFERENCE, toId, type Block } from "../../../shared/unity-yaml"
import { readFields, resize, type Fields, type Link } from "./fields"

const KINDS = {
	"2db441f589c3407bb6fb5f02ff8ab541": "shapes",
	"6fd7cab7d93b403280f2f9da978d8a4f": "sync",
	a162bb8ec7e24a5abcf457887f1df3fa: "objects",
	"0adf335711644e34b6c635e94ae61fa7": "materials",
	b259b73280ead4e4fbbdafc5e29175d1: "swaps",
	"42581d8044b64899834d3d515ab3a144": "proxy",
	"2df373bf91cf30b4bbd495e11cb1a2ec": "merge",
	"3b29d45007c5493d926d2cd45a489529": "menu",
} as const
export type Kind = (typeof KINDS)[keyof typeof KINDS]

export interface Component {
	id: bigint
	kind: Kind
	host: bigint
	fields: Fields
}

const isKnown = (guid: string): guid is keyof typeof KINDS => Object.hasOwn(KINDS, guid)

export function componentOf({ id, body }: Block, resolve: (id: bigint) => bigint): Component | null {
	const script = reference(body, "m_Script")?.guid
	if (!script || !isKnown(script)) return null
	const fields = readFields(body)
	for (const [path, link] of fields.links) if (!link.guid) fields.links.set(path, { id: resolve(link.id) })
	return { id, kind: KINDS[script], host: resolve(reference(body, "m_GameObject")?.id ?? 0n), fields }
}

const CHANGE = new RegExp(
	String.raw`^ *${REFERENCE}\s+propertyPath: '?([\w.[\]]+)'?\r?\n +value: ?([\s\S]*?)\r?\n +objectReference: ${REFERENCE}`,
)

const SIZE = /^(.+)\.Array\.size$/

export function changeComponents(components: Component[], changes: string[]): Component[] {
	if (!components.length) return components
	const changed = new Map(components.map((component) => [component.id, component]))
	const copied = new Map<bigint, Fields>()
	const fieldsOf = (id: bigint) => {
		const component = changed.get(id)
		if (!component) return undefined
		const known = copied.get(id)
		if (known) return known
		const { values, links } = component.fields
		const fields = { values: new Map(values), links: new Map(links) }
		copied.set(id, fields)
		changed.set(id, { ...component, fields })
		return fields
	}
	const found = changes.flatMap((change) => {
		const [, target, , path, value, id, guid] = change.match(CHANGE) ?? []
		const fields = target && fieldsOf(toId(target))
		return fields ? [{ fields, path: path!, value: value!, id: toId(id!), guid, list: path!.match(SIZE)?.[1] }] : []
	})
	for (const { fields, list, value } of found) if (list) resize(fields, list, Number(value) || 0)
	for (const { fields, path, value, id, guid, list } of found) {
		if (list) continue
		if (guid || id || fields.links.has(path)) fields.links.set(path, { id, guid, outer: !guid })
		else fields.values.set(path, value)
	}
	return [...changed.values()]
}

export function liftComponent(
	{ id, kind, host, fields }: Component,
	up: (id: bigint) => bigint,
	resolve: (id: bigint) => bigint,
): Component {
	const lifted = ({ id, guid, outer }: Link): Link => {
		if (guid || !id) return { id, guid }
		return { id: outer ? resolve(id) : up(id) }
	}
	const links = new Map([...fields.links].map(([path, link]) => [path, lifted(link)]))
	return { id: up(id), kind, host: up(host), fields: { values: fields.values, links } }
}

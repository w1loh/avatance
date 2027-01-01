import { scalar } from "../../../shared/unity-clip"
import { off, reference, splitBlocks, type Block } from "../unity-yaml"

export interface SceneRoot {
	id: string
	name: string
	active: boolean
	text: string
	sources: string[]
	described: boolean
}

const OBJECT = "1"
const TRANSFORMS = new Set(["4", "224"])
const INSTANCE = "1001"
const MAX_DEPTH = 1000
const DESCRIPTOR = /^ {2}ViewPosition: /m

export const isDescribed = (text: string) => DESCRIPTOR.test(text)
export const sourcesOf = (text: string) => [
	...new Set([...text.matchAll(/^ {2}m_SourcePrefab: \{[^{}]*?guid: ([0-9a-f]{32})/gm)].map((m) => m[1]!)),
]

function newFinder(found: Block[]) {
	const fathers = new Map<bigint, bigint>()
	const transforms = new Map<bigint, bigint>()
	for (const { type, id, body, stripped } of found) {
		if (stripped) fathers.set(id, reference(body, "m_PrefabInstance")?.id ?? 0n)
		else if (type === INSTANCE) fathers.set(id, reference(body, "m_TransformParent")?.id ?? 0n)
		else if (TRANSFORMS.has(type)) {
			fathers.set(id, reference(body, "m_Father")?.id ?? 0n)
			transforms.set(reference(body, "m_GameObject")?.id ?? 0n, id)
		}
	}
	const roots = new Map<bigint, bigint>()
	const climb = (start: bigint) => {
		const way: bigint[] = []
		let at = start
		while (!roots.has(at) && way.length < MAX_DEPTH) {
			way.push(at)
			const father = fathers.get(at)
			if (!father) break
			at = father
		}
		const root = roots.get(at) ?? at
		for (const id of way) roots.set(id, root)
		return root
	}
	return (block: Block) => {
		if (fathers.has(block.id)) return climb(block.id)
		const object = block.type === OBJECT ? block.id : reference(block.body, "m_GameObject")?.id
		if (!object) return undefined
		return climb(transforms.get(object) ?? object)
	}
}

const NAMED = /^ *- target: \{fileID: (-?\d+)[^{}]*\}\s+propertyPath: m_Name\r?\n +value: ?(.*)$/m
const SWITCHED = /^ *- target: \{fileID: (-?\d+)[^{}]*\}\s+propertyPath: m_IsActive\r?\n +value: ?0 *$/gm

function describe(root: bigint, found: Block[]): Pick<SceneRoot, "name" | "active"> {
	const top = found.find((b) => b.id === root)
	if (top?.type === INSTANCE) {
		const [, target, name = ""] = top.body.match(NAMED) ?? []
		return { name: scalar(name), active: ![...top.body.matchAll(SWITCHED)].some((m) => m[1] === target) }
	}
	const object = reference(top?.body ?? "", "m_GameObject")?.id
	const body = found.find((b) => b.type === OBJECT && b.id === object)?.body ?? ""
	return { name: scalar(body.match(/^ {2}m_Name: ?(.*)$/m)?.[1] ?? ""), active: !off(body, "m_IsActive") }
}

export function sceneRoots(text: string): SceneRoot[] {
	const found = splitBlocks(text)
	const rootOf = newFinder(found)
	const groups = new Map<bigint, Block[]>()
	for (const block of found) {
		const root = rootOf(block)
		if (!root) continue
		const group = groups.get(root)
		if (group) group.push(block)
		else groups.set(root, [block])
	}
	return [...groups].map(([root, group]) => {
		const body = group.map((b) => b.body).join("")
		return {
			id: String(root),
			...describe(root, group),
			text: body,
			sources: sourcesOf(body),
			described: group.some((b) => isDescribed(b.body)),
		}
	})
}

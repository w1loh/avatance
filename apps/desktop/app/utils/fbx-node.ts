import type { FBXNode, FBXProperty } from "fbx-parser"

export const child = (node: FBXNode | undefined, name: string) => node?.nodes.find((n) => n.name === name)

export function values(node: FBXNode | undefined): number[] {
	if (!node) return []
	const value = node.props[0] ?? child(node, "a")?.props[0]
	return Array.isArray(value) ? value.map(Number) : []
}

export const key = (value: FBXProperty | undefined) => String(value)
function text(value: FBXProperty | undefined) {
	const raw = String(value ?? "")
	if (/[^\u0000-\u00ff]/.test(raw)) return raw
	try {
		return new TextDecoder("utf-8", { fatal: true }).decode(Uint8Array.from(raw, (c) => c.charCodeAt(0)))
	} catch {
		return raw
	}
}

export const nameOf = (node: FBXNode, type: string) => text(node.props[1]).split("\0")[0]!.replace(`${type}::`, "")

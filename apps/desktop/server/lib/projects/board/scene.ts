import { HEADER, NONE, OWNER } from "./yaml"

type Pair = [number, number]
export interface Rect {
	min: Pair
	max: Pair
	pivot: Pair
	at: Pair
	size: Pair
}

export interface Node {
	id: number
	transform: number
	name: string
	parent: number
	rect: Rect | null
	components: number[]
	scale: number
}

export const ref = (id: number) => `{fileID: ${id}}`
const pair = ([x, y]: Pair) => `{x: ${x}, y: ${y}}`

export class Scene {
	private last = 100000
	private readonly nodes: Node[] = []
	private readonly blocks: string[] = []
	private readonly children = new Map<number, number[]>()

	node(name: string, parent: Node | null, rect: Rect | null, scale = 1): Node {
		const id = ++this.last
		const transform = ++this.last
		this.children.set(transform, [])
		if (parent) this.children.get(parent.transform)!.push(transform)
		const node = { id, transform, name, parent: parent?.transform ?? 0, rect, scale, components: [] }
		this.nodes.push(node)
		return node
	}

	add(node: Node, type: number, kind: string, fields: string): number {
		const id = ++this.last
		node.components.push(id)
		this.blocks.push(`--- !u!${type} &${id}\n${kind}:\n${OWNER}  m_GameObject: ${ref(node.id)}\n${fields}`)
		return id
	}

	behaviour(node: Node, type: string, fields = ""): number {
		return this.add(
			node,
			114,
			"MonoBehaviour",
			`  m_Enabled: 1
  m_EditorHideFlags: 0
  m_Script: ${type}
  m_Name: 
  m_EditorClassIdentifier: 
${fields}`,
		)
	}

	close(): string {
		const objects = this.nodes.map(({ id, transform, name, parent, rect, components, scale }) => {
			const children = this.children.get(transform)!
			return `--- !u!1 &${id}
GameObject:
${OWNER}  serializedVersion: 6
  m_Component:${[transform, ...components].map((c) => `\n  - component: ${ref(c)}`).join("")}
  m_Layer: 0
  m_Name: ${name}
  m_TagString: Untagged
  m_Icon: ${NONE}
  m_NavMeshLayer: 0
  m_StaticEditorFlags: 0
  m_IsActive: 1
--- !u!${rect ? 224 : 4} &${transform}
${rect ? "RectTransform" : "Transform"}:
${OWNER}  m_GameObject: ${ref(id)}
  m_LocalRotation: {x: 0, y: 0, z: 0, w: 1}
  m_LocalPosition: {x: 0, y: 0, z: 0}
  m_LocalScale: {x: ${scale}, y: ${scale}, z: ${scale}}
  m_ConstrainProportionsScale: 0
  m_Children:${children.map((c) => `\n  - ${ref(c)}`).join("") || " []"}
  m_Father: ${ref(parent)}
  m_LocalEulerAnglesHint: {x: 0, y: 0, z: 0}
${
	rect
		? `  m_AnchorMin: ${pair(rect.min)}
  m_AnchorMax: ${pair(rect.max)}
  m_AnchoredPosition: ${pair(rect.at)}
  m_SizeDelta: ${pair(rect.size)}
  m_Pivot: ${pair(rect.pivot)}
`
		: ""
}`
		})
		return HEADER + [...objects, ...this.blocks].join("")
	}
}

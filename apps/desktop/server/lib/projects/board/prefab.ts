import {
	BOARD_WIDTH,
	type BoardFontName,
	type BoardLayer,
	type BoardLayout,
	type BoardText,
	ROUND,
} from "../../../../shared/types"
import { FONT_ID, FONT_MATERIAL_ID } from "./font"
import { MESH_ID } from "./mesh"
import { asset, color, color32, HEADER, NONE, OWNER, quote, script } from "./yaml"

const UI = {
	scaler: "0cd44c1031e13a943bb63640046fad76",
	raycaster: "dc42784cf147c0c48a680349fa168899",
	image: "fe87c0e1cc204ed48ad3b37840f39efc",
	scroll: "1aa08ab6e0800fa44ae55d278d1423e3",
	bar: "2a4db7a114972834c8e4117be1d82ba3",
	mask: "3312d7739989d2b4e91e6319e9a96d76",
	text: "f4688fdb7df04437aeb418b961361dc5",
}
const SHAPE = script("661092b4961be7145bfbe56e1e62337b", -1533785930)
const HIT = 14
const TOP_LEFT = { min: [0, 1], max: [0, 1], pivot: [0, 1] } satisfies Partial<Rect>
const FILL = { min: [0, 0], max: [1, 1], pivot: [0.5, 0.5] } satisfies Partial<Rect>

type Pair = [number, number]
interface Rect {
	min: Pair
	max: Pair
	pivot: Pair
	at: Pair
	size: Pair
}
interface Area {
	x: number
	y: number
	width: number
	height: number
}

export interface BoardParts {
	fonts: Record<BoardFontName, string>
	mark: string
	round: string
	mesh: string
	body: string
	shape: boolean
}

const ref = (id: number) => `{fileID: ${id}}`
const pair = ([x, y]: Pair) => `{x: ${x}, y: ${y}}`
const place = ({ x, y, width, height }: Area): Rect => ({ ...TOP_LEFT, at: [x, -y], size: [width, height] })

class Scene {
	private last = 100000
	private readonly blocks: string[] = []
	private readonly children = new Map<number, number[]>()

	node(name: string, parent: number, rect: Rect | null): Node {
		const id = ++this.last
		const transform = ++this.last
		this.children.set(transform, [])
		this.children.get(parent)?.push(transform)
		return { id, transform, name, parent, rect, components: [], size: [1, 1, 1] }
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

	close(nodes: Node[]): string {
		const vector = ([x, y, z]: number[]) => `{x: ${x}, y: ${y}, z: ${z}}`
		const objects = nodes.map(({ id, transform, name, parent, rect, components, size }) => {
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
  m_LocalScale: ${vector(size)}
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

interface Node {
	id: number
	transform: number
	name: string
	parent: number
	rect: Rect | null
	components: number[]
	size: [number, number, number]
}

function graphic(tint: string, options: { hit?: boolean; pad?: number; sprite?: string; radius?: number } = {}) {
	const pad = -(options.pad ?? 0)
	return `  m_Material: ${NONE}
  m_Color: ${tint}
  m_RaycastTarget: ${options.hit ? 1 : 0}
  m_RaycastPadding: {x: ${pad}, y: 0, z: ${pad}, w: 0}
  m_Maskable: 1
  m_Sprite: ${options.sprite ? asset(options.sprite, 21300000, 3) : NONE}
  m_Type: ${options.radius ? 1 : 0}
  m_PreserveAspect: 0
  m_FillCenter: 1
  m_PixelsPerUnitMultiplier: ${options.radius ? ROUND.radius / options.radius : 1}
`
}

export function boardPrefab(layout: BoardLayout, parts: BoardParts): string {
	const { width, height, view, bar, mark } = layout
	const scene = new Scene()
	const nodes: Node[] = []
	const unit = BOARD_WIDTH / width

	const rounded = (radius = 0) => (radius ? { sprite: parts.round, radius } : {})

	const node = (name: string, parent: Node | null, rect: Rect | null) => {
		const made = scene.node(name, parent?.transform ?? 0, rect)
		nodes.push(made)
		return made
	}
	function image(name: string, parent: Node, rect: Rect, ...look: Parameters<typeof graphic>) {
		const made = node(name, parent, rect)
		scene.add(made, 222, "CanvasRenderer", "  m_CullTransparentMesh: 1\n")
		return { node: made, image: scene.behaviour(made, script(UI.image), graphic(...look)) }
	}
	function write(parent: Node, one: BoardText) {
		const made = node("Text", parent, place(one))
		const font = parts.fonts[one.font]
		scene.add(made, 222, "CanvasRenderer", "  m_CullTransparentMesh: 1\n")
		scene.behaviour(
			made,
			script(UI.text),
			`  m_Material: ${NONE}
  m_Color: {r: 1, g: 1, b: 1, a: 1}
  m_RaycastTarget: 0
  m_RaycastPadding: {x: 0, y: 0, z: 0, w: 0}
  m_Maskable: 1
  m_text: ${quote(one.text)}
  m_isRightToLeft: 0
  m_fontAsset: ${asset(font, FONT_ID)}
  m_sharedMaterial: ${asset(font, FONT_MATERIAL_ID)}
  m_fontColor32:
    serializedVersion: 2
    rgba: ${color32(one.color)}
  m_fontColor: ${color(one.color)}
  m_fontSize: ${one.size}
  m_fontSizeBase: ${one.size}
  m_fontWeight: 400
  m_enableAutoSizing: 0
  m_fontStyle: 0
  m_HorizontalAlignment: ${one.align === "right" ? 4 : 1}
  m_VerticalAlignment: 256
  m_enableWordWrapping: 0
  m_TextWrappingMode: 0
  m_overflowMode: 0
  m_enableKerning: 0
  m_ActiveFontFeatures: 
  m_isRichText: 0
  m_parseCtrlCharacters: 0
  m_margin: {x: 0, y: 0, z: 0, w: 0}
`,
		)
	}
	function fill(parent: Node, { boxes, texts }: BoardLayer) {
		for (const box of boxes) image("Line", parent, place(box), color(box.color), rounded(box.radius))
		for (const text of texts) write(parent, text)
	}

	const root = node("CreditBoard", null, null)
	const body = node("Body", root, null)
	scene.add(body, 33, "MeshFilter", `  m_Mesh: ${asset(parts.mesh, MESH_ID)}\n`)
	scene.add(
		body,
		23,
		"MeshRenderer",
		`  m_Enabled: 1
  m_CastShadows: 1
  m_ReceiveShadows: 1
  m_LightProbeUsage: 1
  m_ReflectionProbeUsage: 1
  m_Materials:
  - ${asset(parts.body, 2100000)}
`,
	)

	const canvas = node("Canvas", root, { ...FILL, max: [0, 0], at: [0, 0], size: [width, height] })
	canvas.size = [unit, unit, unit]
	scene.add(
		canvas,
		223,
		"Canvas",
		`  m_Enabled: 1
  serializedVersion: 3
  m_RenderMode: 2
  m_Camera: ${NONE}
  m_PlaneDistance: 100
  m_PixelPerfect: 0
  m_ReceivesEvents: 1
  m_OverrideSorting: 0
  m_OverridePixelPerfect: 0
  m_SortingBucketNormalizedSize: 0
  m_AdditionalShaderChannelsFlag: 25
  m_SortingLayerID: 0
  m_SortingOrder: 0
  m_TargetDisplay: 0
`,
	)
	scene.behaviour(canvas, script(UI.scaler), "  m_DynamicPixelsPerUnit: 1\n  m_ReferencePixelsPerUnit: 100\n")
	scene.behaviour(canvas, script(UI.raycaster), "  m_IgnoreReversedGraphics: 1\n  m_BlockingObjects: 0\n")
	if (parts.shape) scene.behaviour(canvas, SHAPE, "  AllowFocusView: 1\n")
	scene.add(
		canvas,
		65,
		"BoxCollider",
		`  m_Material: ${NONE}
  m_IsTrigger: 1
  m_Enabled: 1
  serializedVersion: 2
  m_Size: {x: ${width}, y: ${height}, z: 1}
  m_Center: {x: 0, y: 0, z: 0}
`,
	)

	const panel = image("Panel", canvas, { ...FILL, at: [0, 0], size: [0, 0] }, color(layout.back), {
		hit: true,
		...rounded(layout.radius),
	}).node
	fill(panel, layout.fixed)
	image("Mark", panel, place({ ...mark, width: mark.size, height: mark.size }), color(mark.color), {
		sprite: parts.mark,
	})

	const list = image("List", panel, place(view), color("#ffffff", 0), { hit: true }).node
	scene.behaviour(list, script(UI.mask), "  m_Padding: {x: 0, y: 0, z: 0, w: 0}\n  m_Softness: {x: 0, y: 0}\n")
	const content = node("Content", list, place({ x: 0, y: 0, width: view.width, height: layout.length }))
	fill(content, layout.list)

	const track = image("Scrollbar", panel, place(bar), color(bar.color), {
		hit: true,
		pad: HIT,
		...rounded(bar.radius),
	}).node
	const handle = image("Handle", track, { ...FILL, at: [0, 0], size: [0, 0] }, color(bar.handle), {
		hit: true,
		pad: HIT,
		...rounded(bar.radius),
	})
	const scrollbar = scene.behaviour(
		track,
		script(UI.bar),
		`  m_Navigation:
    m_Mode: 0
  m_Transition: 0
  m_Interactable: 1
  m_TargetGraphic: ${ref(handle.image)}
  m_HandleRect: ${ref(handle.node.transform)}
  m_Direction: 2
  m_Value: 1
  m_Size: ${Math.round((view.height / layout.length) * 1e4) / 1e4}
  m_NumberOfSteps: 0
`,
	)
	scene.behaviour(
		list,
		script(UI.scroll),
		`  m_Content: ${ref(content.transform)}
  m_Horizontal: 0
  m_Vertical: 1
  m_MovementType: 2
  m_Inertia: 1
  m_DecelerationRate: 0.135
  m_ScrollSensitivity: 40
  m_Viewport: ${ref(list.transform)}
  m_HorizontalScrollbar: ${NONE}
  m_VerticalScrollbar: ${ref(scrollbar)}
  m_VerticalScrollbarVisibility: 1
  m_VerticalScrollbarSpacing: 0
`,
	)
	return scene.close(nodes)
}

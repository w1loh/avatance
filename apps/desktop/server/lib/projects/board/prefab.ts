import { BOARD_WIDTH, type BoardFontName, type BoardLayer, type BoardLayout } from "../../../../shared/board"
import { MESH_ID } from "./mesh"
import { type Node, type Rect, Scene } from "./scene"
import { CANVAS, collider, graphic, type Look, renderer, scrollbar, scrollRect, text, UI } from "./ui"
import { asset, color } from "./yaml"

const HIT = 14
const FILL: Rect = { min: [0, 0], max: [1, 1], pivot: [0.5, 0.5], at: [0, 0], size: [0, 0] }

const place = ({ x, y, width, height }: { x: number; y: number; width: number; height: number }): Rect => ({
	min: [0, 1],
	max: [0, 1],
	pivot: [0, 1],
	at: [x, -y],
	size: [width, height],
})

export interface BoardParts {
	fonts: Record<BoardFontName, string>
	mark: string
	round: string
	mesh: string
	body: string
	shape: boolean
}

function newBrush(scene: Scene, parts: BoardParts) {
	function draw(name: string, parent: Node, rect: Rect, type: string, fields: string) {
		const node = scene.node(name, parent, rect)
		scene.add(node, 222, "CanvasRenderer", "  m_CullTransparentMesh: 1\n")
		return { node, id: scene.behaviour(node, type, fields) }
	}
	const image = (name: string, parent: Node, rect: Rect, tint: string, look: Look = {}) =>
		draw(name, parent, rect, UI.image, graphic(tint, look.radius ? { sprite: parts.round, ...look } : look))
	function fill(parent: Node, { boxes, texts }: BoardLayer) {
		for (const box of boxes) image("Line", parent, place(box), color(box.color), { radius: box.radius })
		for (const one of texts) draw("Text", parent, place(one), UI.text, text(one, parts.fonts))
	}
	return { image, fill }
}
type Brush = ReturnType<typeof newBrush>

function addBody(scene: Scene, root: Node, parts: BoardParts) {
	const body = scene.node("Body", root, null)
	scene.add(body, 33, "MeshFilter", `  m_Mesh: ${asset(parts.mesh, MESH_ID)}\n`)
	scene.add(body, 23, "MeshRenderer", renderer(parts.body))
}

function addCanvas(scene: Scene, root: Node, { width, height }: BoardLayout, shape: boolean): Node {
	const canvas = scene.node("Canvas", root, { ...FILL, max: [0, 0], size: [width, height] }, BOARD_WIDTH / width)
	scene.add(canvas, 223, "Canvas", CANVAS)
	scene.behaviour(canvas, UI.scaler, "  m_DynamicPixelsPerUnit: 1\n  m_ReferencePixelsPerUnit: 100\n")
	scene.behaviour(canvas, UI.raycaster, "  m_IgnoreReversedGraphics: 1\n  m_BlockingObjects: 0\n")
	if (shape) scene.behaviour(canvas, UI.shape, "  AllowFocusView: 1\n")
	scene.add(canvas, 65, "BoxCollider", collider({ width, height }))
	return canvas
}

function addList(scene: Scene, { image, fill }: Brush, panel: Node, { view, length, list, bar }: BoardLayout) {
	const { node: viewport } = image("List", panel, place(view), color("#ffffff", 0), { hit: true })
	scene.behaviour(viewport, UI.mask, "  m_Padding: {x: 0, y: 0, z: 0, w: 0}\n  m_Softness: {x: 0, y: 0}\n")
	const content = scene.node("Content", viewport, place({ x: 0, y: 0, width: view.width, height: length }))
	fill(content, list)

	const grip = { hit: true, pad: HIT, radius: bar.radius }
	const { node: track } = image("Scrollbar", panel, place(bar), color(bar.color), grip)
	const handle = image("Handle", track, FILL, color(bar.handle), grip)
	const id = scene.behaviour(
		track,
		UI.bar,
		scrollbar({ image: handle.id, transform: handle.node.transform }, view.height / length),
	)
	scene.behaviour(
		viewport,
		UI.scroll,
		scrollRect({ content: content.transform, viewport: viewport.transform, bar: id }),
	)
}

export function boardPrefab(layout: BoardLayout, parts: BoardParts): string {
	const scene = new Scene()
	const brush = newBrush(scene, parts)
	const root = scene.node("CreditBoard", null, null)
	addBody(scene, root, parts)
	const canvas = addCanvas(scene, root, layout, parts.shape)
	const { node: panel } = brush.image("Panel", canvas, FILL, color(layout.back), { hit: true, radius: layout.radius })
	brush.fill(panel, layout.fixed)
	const { x, y, size, color: tint } = layout.mark
	brush.image("Mark", panel, place({ x, y, width: size, height: size }), color(tint), { sprite: parts.mark })
	addList(scene, brush, panel, layout)
	return scene.close()
}

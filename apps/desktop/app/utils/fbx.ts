import { parseBinary, parseText, type FBXNode } from "fbx-parser"
import { readShapes, readSkin } from "./deform"
import { child, key, nameOf, values } from "./fbx-node"
import { chain, identity, multiply, rotation, scaling, transform, translation, type Mat, type Vec } from "./matrix"
import type { FileBone, ModelFile, MeshSurface } from "./model-file"

function properties(node: FBXNode) {
	const map = new Map<string, number[]>()
	for (const p of child(node, "Properties70")?.nodes ?? []) map.set(String(p.props[0]), p.props.slice(4).map(Number))
	return (name: string, fallback: Vec): Vec => {
		const v = map.get(name)
		return v && v.length >= 3 ? [v[0]!, v[1]!, v[2]!] : v && v.length ? ([v[0]!, 0, 0] as Vec) : fallback
	}
}

function local(node: FBXNode, moved: (name: string) => Vec | undefined): Mat {
	const own = properties(node)
	const p = (name: string, fallback: Vec) => moved(name) ?? own(name, fallback)
	const zero: Vec = [0, 0, 0]
	const rp = p("RotationPivot", zero)
	const sp = p("ScalingPivot", zero)
	return chain(
		translation(p("Lcl Translation", zero)),
		translation(p("RotationOffset", zero)),
		translation(rp),
		rotation(p("PreRotation", zero)),
		rotation(p("Lcl Rotation", zero)),
		rotation(p("PostRotation", zero), true),
		translation(rp, -1),
		translation(p("ScalingOffset", zero)),
		translation(sp),
		scaling(p("Lcl Scaling", [1, 1, 1])),
		translation(sp, -1),
	)
}

function geometric(node: FBXNode): Mat {
	const p = properties(node)
	return chain(
		translation(p("GeometricTranslation", [0, 0, 0])),
		rotation(p("GeometricRotation", [0, 0, 0])),
		scaling(p("GeometricScaling", [1, 1, 1])),
	)
}

function parse(data: Uint8Array): FBXNode[] {
	const head = new TextDecoder().decode(data.subarray(0, 18))
	return head === "Kaydara FBX Binary" ? parseBinary(data) : parseText(new TextDecoder().decode(data))
}

function seatBones(ids: string[], parentOf: (id: string) => string | undefined) {
	const order: string[] = []
	const seats = new Map<string, number>()
	const seat = (id: string, depth = 0) => {
		if (seats.has(id) || depth > 256) return
		const parent = parentOf(id)
		if (parent !== undefined) seat(parent, depth + 1)
		if (seats.has(id)) return
		seats.set(id, order.length)
		order.push(id)
	}
	for (const id of ids) seat(id)
	return { order, seats }
}

function links(
	connections: FBXNode[],
	objects: Map<string, FBXNode>,
	models: Map<string, FBXNode>,
	materials: Map<string, string>,
) {
	const parents = new Map<string, string>()
	const attached = new Map<string, FBXNode[]>()
	const slots = new Map<string, string[]>()
	const push = <T>(into: Map<string, T[]>, to: string, item: T) => {
		const held = into.get(to)
		if (held) held.push(item)
		else into.set(to, [item])
	}
	for (const { props } of connections) {
		if (props[0] !== "OO") continue
		const [from, to] = [key(props[1]), key(props[2])]
		const [node, material] = [objects.get(from), materials.get(from)]
		if (material !== undefined) push(slots, to, material)
		else if (models.has(to)) parents.set(from, to)
		else if (node) push(attached, to, node)
	}
	return { parentOf: (id: string) => parents.get(id), linked: (id: string) => attached.get(id) ?? [], slots }
}

export function openScene(data: Uint8Array) {
	const root = parse(data)
	const top = (name: string) => root.find((n) => n.name === name)
	const geometries = new Map<string, FBXNode>()
	const models = new Map<string, FBXNode>()
	const materials = new Map<string, string>()
	const objects = new Map<string, FBXNode>()
	for (const node of top("Objects")?.nodes ?? []) {
		objects.set(key(node.props[0]), node)
		if (node.name === "Material") materials.set(key(node.props[0]), nameOf(node, "Material"))
		if (node.name === "Geometry" && node.props[2] === "Mesh") geometries.set(key(node.props[0]), node)
		if (node.name === "Model") models.set(key(node.props[0]), node)
	}
	const connections = top("Connections")?.nodes ?? []
	const { parentOf, linked, slots } = links(connections, objects, models, materials)
	const settings = properties(top("GlobalSettings") ?? { name: "", props: [], nodes: [] })
	const [upAxis] = settings("UpAxis", [1, 0, 0])
	const [upSign] = settings("UpAxisSign", [1, 0, 0])
	const up = upAxis === 2 ? rotation([-90 * upSign, 0, 0]) : upSign < 0 ? rotation([180, 0, 0]) : identity()

	const worlds = (moved: (id: string, name: string) => Vec | undefined = () => undefined) => {
		const globals = new Map<string, Mat>()
		return function world(id: string, depth = 0): Mat {
			const cached = globals.get(id)
			if (cached) return cached
			const node = models.get(id)
			if (!node || depth > 256) return up
			const parent = parentOf(id)
			const above = parent === undefined ? up : world(parent, depth + 1)
			const m = multiply(
				above,
				local(node, (name) => moved(id, name)),
			)
			globals.set(id, m)
			return m
		}
	}
	const { order, seats } = seatBones([...models.keys()], parentOf)
	return { models, geometries, objects, connections, settings, up, worlds, order, seats, parentOf, linked, slots }
}

export const bonesOf = ({ order, seats, models, parentOf }: ReturnType<typeof openScene>, world: (id: string) => Mat) =>
	order.map((id): FileBone => ({
		name: nameOf(models.get(id)!, "Model"),
		parent: seats.get(parentOf(id) ?? "") ?? -1,
		position: transform(world(id), 0, 0, 0),
		world: world(id),
	}))

export function openFbx(data: Uint8Array): ModelFile {
	const scene = openScene(data)
	const { models, geometries, settings, up, seats, parentOf, linked, slots } = scene
	const world = scene.worlds()
	const pathOf = (id: string | undefined) => {
		const path: string[] = []
		for (let at = id; at !== undefined && path.length <= 256; at = parentOf(at))
			path.unshift(nameOf(models.get(at)!, "Model"))
		return path
	}
	const [unit] = settings("UnitScaleFactor", [1, 0, 0])
	return {
		meshes: [...geometries].map(([id, geometry]) => {
			const owner = parentOf(id)
			const surface = surfaceOf(geometry)
			return {
				surface,
				matrix: owner === undefined ? up : multiply(world(owner), geometric(models.get(owner)!)),
				path: pathOf(owner),
				node: seats.get(owner ?? "") ?? -1,
				skin: readSkin(id, linked, (bone) => seats.get(bone)),
				shapes: readShapes(id, linked),
				materials: (owner !== undefined && slots.get(owner)) || [""],
				order: [...new Set(Array.from(surface.slots))],
			}
		}),
		bones: bonesOf(scene, world),
		collapsed: [...models.keys()].filter((id) => parentOf(id) === undefined).length === 1,
		named: false,
		unit: unit > 0 ? unit : 1,
	}
}

function uvReader(geometry: FBXNode) {
	const layer = child(geometry, "LayerElementUV")
	const uvs = values(child(layer, "UV"))
	const indices = values(child(layer, "UVIndex"))
	const byCorner = String(child(layer, "MappingInformationType")?.props[0]) === "ByPolygonVertex"
	const indexed = String(child(layer, "ReferenceInformationType")?.props[0]) === "IndexToDirect"
	return (vertex: number, corner: number): [number, number] => {
		const slot = byCorner ? corner : vertex
		const u = indexed ? (indices[slot] ?? 0) : slot
		return [uvs[u * 2] ?? 0, uvs[u * 2 + 1] ?? 0]
	}
}

function assignments(geometry: FBXNode): number[] {
	const layer = child(geometry, "LayerElementMaterial")
	const assigned = values(child(layer, "Materials"))
	const same = String(child(layer, "MappingInformationType")?.props[0] ?? "AllSame") === "AllSame"
	return same ? [assigned[0] ?? 0] : assigned
}

const surfaceOf = (geometry: FBXNode): MeshSurface => ({
	points: values(child(geometry, "Vertices")),
	corners: values(child(geometry, "PolygonVertexIndex")),
	slots: assignments(geometry),
	uvOf: uvReader(geometry),
})

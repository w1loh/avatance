import { parseBinary, parseText, type FBXNode } from "fbx-parser"
import { readShapes, readSkin, type Shape, type Skin } from "./deform"
import { child, key, nameOf, values } from "./fbx-node"
import { chain, identity, multiply, rotation, scaling, transform, translation, type Mat, type Vec } from "./matrix"

const MAX_BONES = 4096

export interface FbxMesh {
	geometry: FBXNode
	matrix: Mat
	path: string[]
	materials: string[]
	order: number[]
	node: number
	skin: Skin | null
	shapes: Shape[]
}

export interface FbxBone {
	name: string
	parent: number
	position: Vec
}

export interface Fbx {
	meshes: FbxMesh[]
	bones: FbxBone[]
	collapsed: boolean
	unit: number
}

function properties(node: FBXNode) {
	const map = new Map<string, number[]>()
	for (const p of child(node, "Properties70")?.nodes ?? []) map.set(String(p.props[0]), p.props.slice(4).map(Number))
	return (name: string, fallback: Vec): Vec => {
		const v = map.get(name)
		return v && v.length >= 3 ? [v[0]!, v[1]!, v[2]!] : v && v.length ? ([v[0]!, 0, 0] as Vec) : fallback
	}
}

function local(node: FBXNode): Mat {
	const p = properties(node)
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
		if (seats.has(id) || order.length >= MAX_BONES) return
		seats.set(id, order.length)
		order.push(id)
	}
	for (const id of ids) seat(id)
	return { order, seats }
}

export function openFbx(data: Uint8Array): Fbx {
	const root = parse(data)
	const top = (name: string) => root.find((n) => n.name === name)
	const geometries = new Map<string, FBXNode>()
	const models = new Map<string, FBXNode>()
	const materials = new Map<string, string>()
	for (const node of top("Objects")?.nodes ?? []) {
		if (node.name === "Material") materials.set(key(node.props[0]), nameOf(node, "Material"))
		if (node.name === "Geometry" && node.props[2] === "Mesh") geometries.set(key(node.props[0]), node)
		if (node.name === "Model") models.set(key(node.props[0]), node)
	}
	const parents = new Map<string, string>()
	const deformers = new Map<string, FBXNode[]>()
	const objects = new Map((top("Objects")?.nodes ?? []).map((node) => [key(node.props[0]), node]))
	const slots = new Map<string, string[]>()
	for (const c of top("Connections")?.nodes ?? []) {
		if (c.props[0] !== "OO") continue
		const [from, to] = [key(c.props[1]), key(c.props[2])]
		if (models.has(to)) parents.set(from, to)
		else if (objects.has(from)) {
			const held = deformers.get(to) ?? []
			held.push(objects.get(from)!)
			deformers.set(to, held)
		}
		const material = materials.get(from)
		if (material !== undefined) slots.set(to, [...(slots.get(to) ?? []), material])
	}
	const settings = properties(top("GlobalSettings") ?? { name: "", props: [], nodes: [] })
	const [upAxis] = settings("UpAxis", [1, 0, 0])
	const [upSign] = settings("UpAxisSign", [1, 0, 0])
	const up = upAxis === 2 ? rotation([-90 * upSign, 0, 0]) : upSign < 0 ? rotation([180, 0, 0]) : identity()

	const globals = new Map<string, Mat>()
	const world = (id: string, depth = 0): Mat => {
		const cached = globals.get(id)
		if (cached) return cached
		const node = models.get(id)
		if (!node || depth > 256) return up
		const parent = parents.get(id)
		const m = multiply(parent && models.has(parent) ? world(parent, depth + 1) : up, local(node))
		globals.set(id, m)
		return m
	}
	const parentOf = (id: string) => {
		const parent = parents.get(id)
		return parent !== undefined && models.has(parent) ? parent : undefined
	}
	const pathOf = (id: string | undefined) => {
		const path: string[] = []
		for (let at = id; at !== undefined && path.length <= 256; at = parentOf(at))
			path.unshift(nameOf(models.get(at)!, "Model"))
		return path
	}
	const { order, seats } = seatBones([...models.keys()], parentOf)
	const linked = (id: string) => deformers.get(id) ?? []
	const [unit] = settings("UnitScaleFactor", [1, 0, 0])
	return {
		meshes: [...geometries].map(([id, geometry]) => {
			const owner = parentOf(id)
			return {
				geometry,
				matrix: owner === undefined ? up : multiply(world(owner), geometric(models.get(owner)!)),
				path: pathOf(owner),
				node: seats.get(owner ?? "") ?? -1,
				skin: readSkin(id, linked, (bone) => seats.get(bone)),
				shapes: readShapes(id, linked),
				materials: (owner !== undefined && slots.get(owner)) || [""],
				order: [...new Set(assignments(geometry))],
			}
		}),
		bones: order.map((id) => ({
			name: nameOf(models.get(id)!, "Model"),
			parent: seats.get(parentOf(id) ?? "") ?? -1,
			position: transform(world(id), 0, 0, 0),
		})),
		collapsed: [...models.keys()].filter((id) => parentOf(id) === undefined).length === 1,
		unit: unit > 0 ? unit : 1,
	}
}

export function assignments(geometry: FBXNode): number[] {
	const layer = child(geometry, "LayerElementMaterial")
	const assigned = values(child(layer, "Materials"))
	const same = String(child(layer, "MappingInformationType")?.props[0] ?? "AllSame") === "AllSame"
	return same ? [assigned[0] ?? 0] : assigned
}

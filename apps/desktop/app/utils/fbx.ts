import { parseBinary, parseText, type FBXNode, type FBXProperty } from "fbx-parser"
import { chain, identity, multiply, rotation, scaling, transform, translation, type Mat, type Vec } from "./matrix"

export interface Part {
	name: string
	positions: Float32Array
	uvs: Float32Array
}

export interface Model {
	positions: Float32Array
	lines: Uint32Array
	triangles: Uint32Array
	parts: Part[]
	min: Vec
	max: Vec
}

const child = (node: FBXNode | undefined, name: string) => node?.nodes.find((n) => n.name === name)

function values(node: FBXNode | undefined): number[] {
	if (!node) return []
	const value = node.props[0] ?? child(node, "a")?.props[0]
	return Array.isArray(value) ? value.map(Number) : []
}

const key = (value: FBXProperty | undefined) => String(value)
function text(value: FBXProperty | undefined) {
	const raw = String(value ?? "")
	if (/[^\u0000-\u00ff]/.test(raw)) return raw
	try {
		return new TextDecoder("utf-8", { fatal: true }).decode(Uint8Array.from(raw, (c) => c.charCodeAt(0)))
	} catch {
		return raw
	}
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

function scene(root: FBXNode[]) {
	const top = (name: string) => root.find((n) => n.name === name)
	const geometries = new Map<string, FBXNode>()
	const models = new Map<string, FBXNode>()
	const materials = new Map<string, string>()
	for (const node of top("Objects")?.nodes ?? []) {
		if (node.name === "Material")
			materials.set(
				key(node.props[0]),
				text(node.props[1])
					.split("\0")[0]!
					.replace(/^Material::/, ""),
			)
		if (node.name === "Geometry" && node.props[2] === "Mesh") geometries.set(key(node.props[0]), node)
		if (node.name === "Model") models.set(key(node.props[0]), node)
	}
	const parents = new Map<string, string>()
	const slots = new Map<string, string[]>()
	for (const c of top("Connections")?.nodes ?? []) {
		if (c.props[0] !== "OO") continue
		const [from, to] = [key(c.props[1]), key(c.props[2])]
		parents.set(from, to)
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
	const placement = (geometry: string) => {
		const owner = parents.get(geometry)
		const model = owner ? models.get(owner) : undefined
		return {
			matrix: model ? multiply(world(owner!), geometric(model)) : up,
			names: (owner && slots.get(owner)) || [""],
		}
	}
	return { geometries, placement }
}

interface Builder {
	positions: number[]
	lines: number[]
	triangles: number[]
	parts: Map<string, { positions: number[]; uvs: number[] }>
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

function materialReader(geometry: FBXNode, names: string[]) {
	const layer = child(geometry, "LayerElementMaterial")
	const assigned = values(child(layer, "Materials"))
	const same = String(child(layer, "MappingInformationType")?.props[0] ?? "AllSame") === "AllSame"
	return (polygon: number) => names[(same ? assigned[0] : assigned[polygon]) ?? 0] ?? names[0]!
}

function addGeometry(out: Builder, geometry: FBXNode, matrix: Mat, names: string[]) {
	const vertices = values(child(geometry, "Vertices"))
	const polygons = values(child(geometry, "PolygonVertexIndex"))
	const base = out.positions.length / 3
	const count = vertices.length / 3
	for (let i = 0; i < vertices.length; i += 3)
		out.positions.push(...transform(matrix, vertices[i]!, vertices[i + 1]!, vertices[i + 2]!))
	const mesh: Mesh = { out, base, count, seen: new Set(), uvOf: uvReader(geometry) }
	const materialOf = materialReader(geometry, names)
	let face: number[] = []
	let corners: number[] = []
	let broken = false
	let polygon = 0
	for (let corner = 0; corner < polygons.length; corner++) {
		const raw = polygons[corner]!
		const index = raw < 0 ? ~raw : raw
		if (index >= count) broken = true
		face.push(index)
		corners.push(corner)
		if (raw >= 0) continue
		const name = materialOf(polygon++)
		if (!broken) addFace(mesh, face, corners, name)
		face = []
		corners = []
		broken = false
	}
}

interface Mesh {
	out: Builder
	base: number
	count: number
	seen: Set<number>
	uvOf: (vertex: number, corner: number) => [number, number]
}

function addFace({ out, base, count, seen, uvOf }: Mesh, face: number[], corners: number[], name: string) {
	let part = out.parts.get(name)
	if (!part) out.parts.set(name, (part = { positions: [], uvs: [] }))
	for (let i = 1; i + 1 < face.length; i++) {
		out.triangles.push(base + face[0]!, base + face[i]!, base + face[i + 1]!)
		for (const k of [0, i, i + 1]) {
			const at = (base + face[k]!) * 3
			part.positions.push(out.positions[at]!, out.positions[at + 1]!, out.positions[at + 2]!)
			part.uvs.push(...uvOf(face[k]!, corners[k]!))
		}
	}
	for (let i = 0; i < face.length; i++) {
		const a = face[i]!
		const b = face[(i + 1) % face.length]!
		const edge = a < b ? a * count + b : b * count + a
		if (a === b || seen.has(edge)) continue
		seen.add(edge)
		out.lines.push(base + a, base + b)
	}
}

function bounds(positions: number[]) {
	const min: Vec = [Infinity, Infinity, Infinity]
	const max: Vec = [-Infinity, -Infinity, -Infinity]
	for (let i = 0; i < positions.length; i++) {
		const axis = i % 3
		min[axis] = Math.min(min[axis]!, positions[i]!)
		max[axis] = Math.max(max[axis]!, positions[i]!)
	}
	return { min, max }
}

export function readModel(data: Uint8Array): Model {
	const { geometries, placement } = scene(parse(data))
	const out: Builder = { positions: [], lines: [], triangles: [], parts: new Map() }
	for (const [id, geometry] of geometries) {
		const { matrix, names } = placement(id)
		addGeometry(out, geometry, matrix, names)
	}
	return {
		positions: new Float32Array(out.positions),
		lines: new Uint32Array(out.lines),
		triangles: new Uint32Array(out.triangles),
		parts: [...out.parts].map(([name, part]) => ({
			name,
			positions: new Float32Array(part.positions),
			uvs: new Float32Array(part.uvs),
		})),
		...bounds(out.positions),
	}
}

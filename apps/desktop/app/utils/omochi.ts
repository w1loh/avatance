import type { Shape, Skin } from "./deform"
import { chain, rotation, transform, type Mat } from "./matrix"
import type { FileBone, FileMesh, ModelFile, MeshSurface } from "./model-file"

const MAGIC = 0x0053524f
const VERSION = 1
const HEADER = 16
const CENTIMETERS = 100
const ADDED_SUFFIX = /_MFBase$/
const BROKEN = "この .omochi ファイルは読み取れません。"

interface BufferView {
	byte_offset: number
	byte_length: number
	component_type: string
	component_count: number
}
interface ShapeKey {
	name: string
	relative_key_index: number | null
	positions: number
}
interface OmochiMesh {
	positions: number
	loop_vertex_indices: number
	polygon_loop_counts: number
	polygon_material_indices: number
	uv_layers: { data: number }[]
	materials: ({ name: string } | null)[]
	vertex_groups: { name: string; vertex_indices: number; weights: number }[]
	shape_keys: ShapeKey[]
}
interface OmochiObject {
	name: string
	type: string
	world_matrix: number[]
	mesh_index: number | null
	armature_index: number | null
}
interface ArmatureBone {
	name: string
	parent_index: number | null
	matrix_local: number[]
}
interface Omochi {
	coordinate_system: string
	buffer_views: BufferView[]
	objects: OmochiObject[]
	meshes: OmochiMesh[]
	armatures: { bones: ArmatureBone[] }[]
}

const headerOf = (data: Uint8Array) => new DataView(data.buffer, data.byteOffset, data.byteLength)

export const isOmochi = (data: Uint8Array) => data.length >= HEADER && headerOf(data).getUint32(0, true) === MAGIC

function parse(text: string): Omochi {
	try {
		return JSON.parse(text.replace(/\0+$/, ""))
	} catch {
		throw new Error(BROKEN)
	}
}

function unpack(data: Uint8Array) {
	const header = headerOf(data)
	const size = header.getUint32(8, true)
	const start = HEADER + Math.ceil(size / 4) * 4
	if (header.getUint32(4, true) !== VERSION || start + header.getUint32(12, true) > data.length)
		throw new Error(BROKEN)
	const file = parse(new TextDecoder().decode(data.subarray(HEADER, HEADER + size)))
	if (file.coordinate_system !== "blender_z_up") throw new Error(BROKEN)
	const bytes = (index: number, type: string) => {
		const view = file.buffer_views[index]
		const from = start + (view?.byte_offset ?? 0)
		if (!view || view.component_type !== type || from + view.byte_length > data.length) throw new Error(BROKEN)
		return new Uint8Array(data.subarray(from, from + view.byte_length)).buffer
	}
	return {
		file,
		floats: (index: number) => new Float32Array(bytes(index, "float32")),
		integers: (index: number) => new Uint32Array(bytes(index, "uint32")),
	}
}

type Reader = ReturnType<typeof unpack>

const toColumns = (rows: number[]): Mat => Float64Array.from({ length: 16 }, (_, i) => rows[(i % 4) * 4 + (i >> 2)]!)

function parentsFirst(bones: ArmatureBone[]): Set<number> {
	const order = new Set<number>()
	for (const start of bones.keys()) {
		const way = new Set<number>()
		for (let at: number | null = start; at !== null && !order.has(at); at = bones[at]!.parent_index) {
			if (way.has(at) || !bones[at]) throw new Error(BROKEN)
			way.add(at)
		}
		for (const index of [...way].reverse()) order.add(index)
	}
	return order
}

function readBones({ file }: Reader, up: Mat) {
	const bones: FileBone[] = []
	const seats = new Map<string, number>()
	for (const { name, armature_index: index, world_matrix: world } of file.objects) {
		const armature = index === null ? undefined : file.armatures[index]
		if (!armature) continue
		const matrix = chain(up, toColumns(world))
		const root = bones.length
		bones.push({ name, parent: -1, position: transform(matrix, 0, 0, 0), world: matrix })
		const placed = new Map<number | null, number>([[null, root]])
		for (const index of parentsFirst(armature.bones)) {
			const { name: full, parent_index: parent, matrix_local: local } = armature.bones[index]!
			const world = chain(matrix, toColumns(local))
			placed.set(index, bones.length)
			if (!seats.has(full)) seats.set(full, bones.length)
			bones.push({
				name: full.replace(ADDED_SUFFIX, ""),
				parent: placed.get(parent)!,
				position: transform(world, 0, 0, 0),
				world,
			})
		}
	}
	return { bones, seats }
}

function readSurface(mesh: OmochiMesh, { floats, integers }: Reader): MeshSurface {
	const points = floats(mesh.positions)
	const loops = integers(mesh.loop_vertex_indices)
	const corners = Float64Array.from(loops)
	let end = 0
	for (const count of integers(mesh.polygon_loop_counts)) {
		end += count
		if (count && end <= corners.length) corners[end - 1] = -loops[end - 1]! - 1
	}
	const layer = mesh.uv_layers[0]
	const uvs = layer ? floats(layer.data) : new Float32Array()
	return {
		points,
		corners,
		slots: integers(mesh.polygon_material_indices),
		uvOf: (_, corner) => [uvs[corner * 2] ?? 0, uvs[corner * 2 + 1] ?? 0],
	}
}

function readSkin({ vertex_groups: groups }: OmochiMesh, seats: Map<string, number>, reader: Reader): Skin | null {
	const skin: Skin = { joints: [], weights: [] }
	for (const { name, vertex_indices: vertices, weights } of groups) {
		const seat = seats.get(name)
		if (seat === undefined) continue
		const amounts = reader.floats(weights)
		for (const [i, point] of reader.integers(vertices).entries()) {
			if (!(amounts[i]! > 0)) continue
			;(skin.joints[point] ??= []).push(seat)
			;(skin.weights[point] ??= []).push(amounts[i]!)
		}
	}
	return skin.joints.length ? skin : null
}

function readShapes({ shape_keys: keys }: OmochiMesh, { floats }: Reader): Shape[] {
	const shapes: Shape[] = []
	for (const { name, relative_key_index: relative, positions } of keys) {
		const basis = relative === null ? undefined : keys[relative]
		if (!basis) continue
		const from = floats(basis.positions)
		const to = floats(positions)
		const points: number[] = []
		const deltas: number[] = []
		for (let i = 0; i + 2 < to.length; i += 3) {
			const moved = [to[i]! - from[i]!, to[i + 1]! - from[i + 1]!, to[i + 2]! - from[i + 2]!]
			if (moved.every((v) => Math.abs(v) < 1e-7)) continue
			points.push(i / 3)
			deltas.push(...moved)
		}
		shapes.push({ name, points: Uint32Array.from(points), deltas: Float32Array.from(deltas) })
	}
	return shapes
}

export function openOmochi(data: Uint8Array): ModelFile {
	const reader = unpack(data)
	const { file } = reader
	const up = rotation([-90, 0, 0])
	const { bones, seats } = readBones(reader, up)
	const meshes = file.objects.flatMap((object): FileMesh[] => {
		const mesh = object.mesh_index === null ? undefined : file.meshes[object.mesh_index]
		if (!mesh) return []
		const materials = mesh.materials.map((material) => material?.name ?? "")
		return [
			{
				surface: readSurface(mesh, reader),
				matrix: chain(up, toColumns(object.world_matrix)),
				path: [object.name],
				materials: materials.length ? materials : [""],
				order: [...materials.keys()],
				node: -1,
				skin: readSkin(mesh, seats, reader),
				shapes: readShapes(mesh, reader),
			},
		]
	})
	return { meshes, bones, collapsed: false, named: true, unit: CENTIMETERS }
}

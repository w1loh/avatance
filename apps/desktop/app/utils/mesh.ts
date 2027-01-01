import type { FBXNode } from "fbx-parser"
import { strongest, type Shape } from "./deform"
import { assignments, openFbx, type FbxBone, type FbxMesh } from "./fbx"
import { child, values } from "./fbx-node"
import { transform, type Mat, type Vec } from "./matrix"
import { statOf, type MeshStat } from "./stats"

export interface Part {
	name: string
	mesh: number
	points: Uint32Array
	uvs: Float32Array
}

const MAX_BONES = 8192

type Range = [start: number, count: number]

export interface MeshSpan {
	points: Range
	lines: Range
	triangles: Range
	shapes: Shape[]
}

export interface Model {
	positions: Float32Array
	joints: Uint16Array
	weights: Uint8Array
	lines: Uint32Array
	triangles: Uint32Array
	meshes: MeshSpan[]
	parts: Part[]
	bones: FbxBone[]
	min: Vec
	max: Vec
}

export interface Builder {
	positions: number[]
	joints: number[]
	weights: number[]
	lines: number[]
	triangles: number[]
	meshes: MeshSpan[]
	parts: { name: string; mesh: number; points: number[]; uvs: number[] }[]
	bones: FbxBone[]
}

export const newBuilder = (): Builder => ({
	positions: [],
	joints: [],
	weights: [],
	lines: [],
	triangles: [],
	meshes: [],
	parts: [],
	bones: [],
})

export function addBones(out: Builder, bones: FbxBone[], size = 1): number {
	if (!out.bones.length) out.bones.push({ name: "", parent: -1, position: [0, 0, 0] })
	const base = out.bones.length
	for (const { name, parent, position } of bones.slice(0, MAX_BONES - base))
		out.bones.push({
			name,
			parent: parent < 0 ? 0 : base + parent,
			position: position.map((v) => v * size) as Vec,
		})
	return base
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
	const assigned = assignments(geometry)
	return (polygon: number) => names[(assigned.length === 1 ? assigned[0] : assigned[polygon]) ?? 0] ?? names[0]!
}

function addPoints(out: Builder, { geometry, matrix, node, skin }: FbxMesh, bones: number, size: number): number {
	const vertices = values(child(geometry, "Vertices"))
	const count = Math.floor(vertices.length / 3)
	const seat = (joint: number) => (joint >= 0 && joint + bones < out.bones.length ? joint + bones : 0)
	const own: [number, number][] = [[node, 1]]
	for (let i = 0; i < count; i++) {
		const place = transform(matrix, vertices[i * 3]!, vertices[i * 3 + 1]!, vertices[i * 3 + 2]!)
		out.positions.push(place[0] * size, place[1] * size, place[2] * size)
		const joints = skin?.joints[i]
		const held = joints ? strongest(joints, skin!.weights[i]!) : own
		const amounts = [0, 1, 2, 3].map((k) => Math.round((held[k]?.[1] ?? 0) * 255))
		amounts[0]! += 255 - amounts.reduce((sum, amount) => sum + amount, 0)
		for (let k = 0; k < 4; k++) out.joints.push(seat(held[k]?.[0] ?? -1))
		out.weights.push(...amounts)
	}
	return count
}

const placeShape = ({ name, points, deltas }: Shape, matrix: Mat, base: number, size: number): Shape => {
	const [ox, oy, oz] = transform(matrix, 0, 0, 0)
	const moved = new Float32Array(deltas.length)
	for (let i = 0; i + 2 < deltas.length; i += 3) {
		const [x, y, z] = transform(matrix, deltas[i]!, deltas[i + 1]!, deltas[i + 2]!)
		moved.set([(x - ox) * size, (y - oy) * size, (z - oz) * size], i)
	}
	return { name, points: points.map((p) => p + base), deltas: moved }
}

export function addMesh(out: Builder, mesh: FbxMesh, names: string[], bones: number, size = 1) {
	const { geometry, matrix } = mesh
	const base = out.positions.length / 3
	const lines = out.lines.length
	const triangles = out.triangles.length
	const count = addPoints(out, mesh, bones, size)
	const target: Target = {
		out,
		base,
		count,
		mesh: out.meshes.length,
		parts: new Map(),
		seen: new Set(),
		uvOf: uvReader(geometry),
	}
	const materialOf = materialReader(geometry, names)
	const polygons = values(child(geometry, "PolygonVertexIndex"))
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
		if (!broken) addFace(target, face, corners, name)
		face = []
		corners = []
		broken = false
	}
	out.meshes.push({
		points: [base, count],
		lines: [lines, out.lines.length - lines],
		triangles: [triangles, out.triangles.length - triangles],
		shapes: mesh.shapes.map((shape) => placeShape(shape, matrix, base, size)),
	})
}

export const trianglesOf = (out: Builder) => out.meshes.at(-1)!.triangles[1] / 3

interface Target {
	out: Builder
	base: number
	count: number
	mesh: number
	parts: Map<string, Builder["parts"][number]>
	seen: Set<number>
	uvOf: (vertex: number, corner: number) => [number, number]
}

function addFace(target: Target, face: number[], corners: number[], name: string) {
	const { out, base, count, mesh, parts, seen, uvOf } = target
	let part = parts.get(name)
	if (!part) {
		part = { name, mesh, points: [], uvs: [] }
		parts.set(name, part)
		out.parts.push(part)
	}
	for (let i = 1; i + 1 < face.length; i++)
		for (const k of [0, i, i + 1]) {
			out.triangles.push(base + face[k]!)
			part.points.push(base + face[k]!)
			part.uvs.push(...uvOf(face[k]!, corners[k]!))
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

function bounds(positions: number[], ranges: Range[]) {
	const min: Vec = [Infinity, Infinity, Infinity]
	const max: Vec = [-Infinity, -Infinity, -Infinity]
	for (const [start, count] of ranges)
		for (let i = start * 3; i < (start + count) * 3; i++) {
			const axis = i % 3
			min[axis] = Math.min(min[axis]!, positions[i]!)
			max[axis] = Math.max(max[axis]!, positions[i]!)
		}
	return { min, max }
}

export function finish(out: Builder, shown: boolean[] = []): Model {
	return {
		positions: new Float32Array(out.positions),
		joints: new Uint16Array(out.joints),
		weights: new Uint8Array(out.weights),
		lines: new Uint32Array(out.lines),
		triangles: new Uint32Array(out.triangles),
		meshes: out.meshes,
		parts: out.parts.map((part) => ({
			...part,
			points: new Uint32Array(part.points),
			uvs: new Float32Array(part.uvs),
		})),
		bones: out.bones,
		...bounds(
			out.positions,
			out.meshes.filter((_, i) => shown[i] !== false).map((mesh) => mesh.points),
		),
	}
}

export const buffersOf = (model: Model) => [
	model.positions.buffer,
	model.joints.buffer,
	model.weights.buffer,
	model.lines.buffer,
	model.triangles.buffer,
	...model.parts.flatMap((part) => [part.points.buffer, part.uvs.buffer]),
	...model.meshes.flatMap((mesh) => mesh.shapes.flatMap((shape) => [shape.points.buffer, shape.deltas.buffer])),
]

export function readModelStats(data: Uint8Array): { model: Model; stats: MeshStat[] } {
	const out = newBuilder()
	const fbx = openFbx(data)
	const bones = addBones(out, fbx.bones)
	const stats = fbx.meshes.map((mesh) => {
		addMesh(out, mesh, mesh.materials, bones)
		return statOf(mesh, trianglesOf(out))
	})
	return { model: finish(out), stats }
}

export const readModel = (data: Uint8Array): Model => readModelStats(data).model

import { scalar } from "../../shared/unity-clip"
import { splitBlocks } from "../../shared/unity-yaml"
import type { Shape, Skin } from "./deform"
import { identity, invert, mirrored, transform, type Mat } from "./matrix"
import type { FileBone, FileMesh, ModelFile } from "./model-file"

const METERS = 100
const BROKEN = "この Unity のメッシュは読み取れません。"
const CHANNEL = { position: 0, uv: 4, weights: 12, bones: 13 }
const ALIGNMENT = 16
const MAX_STREAMS = 4
const MESH = "43"
const CORNERS: Record<string, number> = { 0: 3, 2: 4 }
const FORMATS: [size: number, read: (view: DataView, at: number) => number][] = [
	[4, (v, at) => v.getFloat32(at, true)],
	[2, (v, at) => half(v.getUint16(at, true))],
	[1, (v, at) => v.getUint8(at) / 0xff],
	[1, (v, at) => Math.max(v.getInt8(at) / 0x7f, -1)],
	[2, (v, at) => v.getUint16(at, true) / 0xffff],
	[2, (v, at) => Math.max(v.getInt16(at, true) / 0x7fff, -1)],
	[1, (v, at) => v.getUint8(at)],
	[1, (v, at) => v.getInt8(at)],
	[2, (v, at) => v.getUint16(at, true)],
	[2, (v, at) => v.getInt16(at, true)],
	[4, (v, at) => v.getUint32(at, true)],
	[4, (v, at) => v.getInt32(at, true)],
]

function half(bits: number): number {
	const sign = bits & 0x8000 ? -1 : 1
	const exponent = (bits >> 10) & 0x1f
	const fraction = bits & 0x3ff
	if (!exponent) return sign * fraction * 2 ** -24
	return exponent === 0x1f ? Number.NaN : sign * (1 + fraction / 1024) * 2 ** (exponent - 15)
}

export const isUnityText = (data: Uint8Array) => new TextDecoder().decode(data.subarray(0, 5)) === "%YAML"

const field = (body: string, name: string) => body.match(new RegExp(`^ *${name}: *(.*?)\\r?$`, "m"))?.[1] ?? ""
const numberOf = (body: string, name: string) => Number(field(body, name)) || 0

function section(body: string, name: string): string {
	const start = body.search(new RegExp(`^ {2}${name}:`, "m"))
	if (start < 0) return ""
	const rest = body.slice(start)
	const end = rest.slice(1).search(/^ {2}[^\s-]/m)
	return end < 0 ? rest : rest.slice(0, end + 1)
}

function unhex(text: string): DataView {
	const data = new Uint8Array(text.length >> 1)
	for (let i = 0; i < data.length; i++) data[i] = Number.parseInt(text.slice(i * 2, i * 2 + 2), 16)
	return new DataView(data.buffer)
}

function readVertices(body: string) {
	const text = section(body, "m_VertexData")
	const count = numberOf(text, "m_VertexCount")
	const view = unhex(field(text, "_typelessdata"))
	const channels = [...text.matchAll(/stream: (\d+)\s+offset: (\d+)\s+format: (\d+)\s+dimension: (\d+)/g)].map(
		([, stream, offset, format, dimension]) => ({
			stream: Number(stream),
			offset: Number(offset),
			format: FORMATS[Number(format)],
			width: Number(dimension) & 0xf,
		}),
	)
	if (channels.some(({ stream }) => stream >= MAX_STREAMS)) throw new Error(BROKEN)
	const strides: number[] = []
	for (const { stream, offset, format, width } of channels)
		if (width)
			strides[stream] = Math.max(strides[stream] ?? 0, offset + Math.ceil(((format?.[0] ?? 0) * width) / 4) * 4)
	const starts: number[] = []
	let end = 0
	for (let stream = 0; stream < strides.length; stream++) {
		starts[stream] = end
		end = Math.ceil((end + (strides[stream] ?? 0) * count) / ALIGNMENT) * ALIGNMENT
	}
	return (index: number): { width: number; values: Float64Array } => {
		const { stream, offset, format, width } = channels[index] ?? { stream: 0, offset: 0, width: 0 }
		if (!width) return { width, values: new Float64Array() }
		const last = starts[stream]! + strides[stream]! * count
		if (!format || last > view.byteLength) throw new Error(BROKEN)
		const [size, read] = format
		const values = new Float64Array(count * width)
		for (let i = 0; i < count; i++)
			for (let k = 0; k < width; k++)
				values[i * width + k] = read(view, starts[stream]! + strides[stream]! * i + offset + size * k)
		return { width, values }
	}
}

function readCorners(body: string) {
	const view = unhex(field(body, "m_IndexBuffer"))
	const size = numberOf(body, "m_IndexFormat") ? 4 : 2
	const corners: number[] = []
	const slots: number[] = []
	const groups = section(body, "m_SubMeshes")
		.split(/^ {2}- /m)
		.slice(1)
	for (const [slot, group] of groups.entries()) {
		const width = CORNERS[field(group, "topology")]
		const first = numberOf(group, "firstByte")
		const count = numberOf(group, "indexCount")
		if (first + count * size > view.byteLength) throw new Error(BROKEN)
		if (!width) continue
		const base = numberOf(group, "baseVertex")
		const indexAt = (i: number) =>
			base + (size === 4 ? view.getUint32(first + i * 4, true) : view.getUint16(first + i * 2, true))
		for (let i = 0; i + width <= count; i += width) {
			for (let k = width - 1; k > 0; k--) corners.push(indexAt(i + k))
			corners.push(-indexAt(i) - 1)
			slots.push(slot)
		}
	}
	return { corners, slots, groups: groups.length }
}

function readShapes(body: string): Shape[] {
	const text = section(body, "m_Shapes")
	const [moved = "", rest = ""] = text.split(/^ {4}shapes:/m)
	const [frames = "", channels = ""] = rest.split(/^ {4}channels:/m)
	const points: number[] = []
	const deltas: number[] = []
	for (const [, x, y, z, index] of moved.matchAll(
		/- vertex: \{x: ([^,]+), y: ([^,]+), z: ([^}]+)\}[\s\S]*?\n +index: (\d+)/g,
	)) {
		points.push(Number(index))
		deltas.push(-Number(x), Number(y), Number(z))
	}
	const ranges = [...frames.matchAll(/firstVertex: (\d+)\s+vertexCount: (\d+)/g)].map(([, first, count]) => [
		Number(first),
		Number(first) + Number(count),
	])
	return [
		...channels.matchAll(/- name: ([\s\S]*?)\r?\n +nameHash: .*\r?\n +frameIndex: (\d+)\r?\n +frameCount: (\d+)/g),
	].map(([, name, first, count]) => {
		const [from = 0, to = 0] = ranges[Number(first) + Number(count) - 1] ?? []
		return {
			name: scalar(name!),
			points: Uint32Array.from(points.slice(from, to)),
			deltas: Float32Array.from(deltas.slice(from * 3, to * 3)),
		}
	})
}

const readBinds = (body: string): Mat[] =>
	section(body, "m_BindPose")
		.split(/^ {2}- /m)
		.slice(1)
		.map((text) => {
			const bind = identity()
			for (const [, row, column, value] of text.matchAll(/e([0-3])([0-3]): (\S+)/g))
				bind[Number(column) * 4 + Number(row)] = Number(value)
			return bind
		})

function readSkin(read: ReturnType<typeof readVertices>, count: number, first: number): Skin | null {
	const bones = read(CHANNEL.bones)
	const weights = read(CHANNEL.weights)
	if (!bones.width) return null
	const skin: Skin = { joints: [], weights: [] }
	for (let i = 0; i < count; i++) {
		const joints: number[] = []
		const amounts: number[] = []
		for (let k = 0; k < bones.width; k++) {
			const amount = weights.width ? weights.values[i * weights.width + k]! : Number(k === 0)
			if (!(amount > 0)) continue
			joints.push(first + bones.values[i * bones.width + k]!)
			amounts.push(amount)
		}
		if (!joints.length) continue
		skin.joints[i] = joints
		skin.weights[i] = amounts
	}
	return skin.joints.length ? skin : null
}

const boneOf = (parent: number, world: Mat, hash?: number): FileBone => ({
	name: "",
	parent,
	position: transform(world, 0, 0, 0),
	world,
	hash,
})

export function openUnityMesh(data: Uint8Array): ModelFile {
	const meshes: FileMesh[] = []
	const bones: FileBone[] = []
	for (const { type, id, body } of splitBlocks(new TextDecoder().decode(data))) {
		if (type !== MESH) continue
		if (numberOf(body, "m_MeshCompression") || field(section(body, "m_StreamData"), "path")) throw new Error(BROKEN)
		const read = readVertices(body)
		const points = read(CHANNEL.position).values
		if (!points.length) throw new Error(BROKEN)
		for (let i = 0; i < points.length; i += 3) points[i] = -points[i]!
		const uvs = read(CHANNEL.uv)
		const { corners, slots, groups } = readCorners(body)
		const hashes = unhex(field(body, "m_BoneNameHashes"))
		const node = bones.length
		const binds = readBinds(body)
		bones.push(boneOf(-1, identity()))
		for (const [i, bind] of binds.entries())
			bones.push(
				boneOf(
					-1,
					mirrored(invert(bind) ?? identity()),
					i * 4 + 4 <= hashes.byteLength ? hashes.getUint32(i * 4, true) : undefined,
				),
			)
		const name = scalar(field(body, "m_Name"))
		meshes.push({
			id: String(id),
			surface: {
				points,
				corners,
				slots,
				uvOf: (vertex) => [uvs.values[vertex * uvs.width] ?? 0, uvs.values[vertex * uvs.width + 1] ?? 0],
			},
			matrix: identity(),
			path: [name],
			materials: Array.from({ length: Math.max(groups, 1) }, () => ""),
			order: [...Array(groups).keys()],
			node,
			skin: readSkin(read, points.length / 3, node + 1),
			shapes: readShapes(body),
		})
	}
	if (!meshes.length) throw new Error(BROKEN)
	return { meshes, bones, collapsed: false, named: false, unit: METERS }
}

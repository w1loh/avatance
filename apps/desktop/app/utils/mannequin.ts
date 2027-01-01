import type { FbxBone } from "./fbx"
import type { Look } from "./looks"
import type { Vec } from "./matrix"
import type { MeshSpan, Model, Part } from "./mesh"

export const FOLDER = "/akane"
export const TEXTURES = ["face", "body", "hair", "wear"]
const opaque = (texture: number): Look => ({ color: [1, 1, 1, 1], alpha: false, cutoff: 0.5, texture })
export const LOOKS: Record<string, Look> = {
	face: { color: [1, 1, 1, 1], alpha: true, cutoff: 0.001, texture: 0 },
	body: opaque(1),
	hair: opaque(2),
	wear: opaque(3),
	inner: { color: [0.01, 0.01, 0.012, 1], alpha: false, cutoff: 0.5, texture: null },
}

export interface MannequinHeader {
	bones: FbxBone[]
	min: Vec
	max: Vec
	meshes: { points: number; lines: number }[]
	parts: { name: string; mesh: number; points: number; min: [number, number]; max: [number, number] }[]
}

const STEPS = 65_535
const from = (min: number, max: number, value: number) => min + (value / STEPS) * (max - min)

function undo(values: Uint16Array, width: number): Uint16Array {
	for (let i = width; i < values.length; i++) values[i]! += values[i - width]!
	return values
}

export function openMannequin(data: ArrayBuffer): Model {
	const size = new DataView(data).getUint32(0, true)
	const { bones, min, max, meshes, parts }: MannequinHeader = JSON.parse(
		new TextDecoder().decode(new Uint8Array(data, 4, size)),
	)
	let at = 4 + size
	const bytes = (count: number) => new Uint8Array(data.slice(at, (at += count)))
	const shorts = (count: number, width: number) => undo(new Uint16Array(data.slice(at, (at += count * 2))), width)

	const count = meshes.reduce((sum, mesh) => sum + mesh.points, 0)
	const edges = meshes.reduce((sum, mesh) => sum + mesh.lines, 0)
	const positions = Float32Array.from(shorts(count * 3, 3), (v, i) => from(min[i % 3]!, max[i % 3]!, v))
	const joints = Uint16Array.from(bytes(count * 4))
	const weights = bytes(count * 4)
	const lines = Uint32Array.from(shorts(edges, 2))
	const opened = parts.map((part): Part => ({
		name: part.name,
		mesh: part.mesh,
		points: Uint32Array.from(shorts(part.points, 1)),
		uvs: Float32Array.from(shorts(part.points * 2, 2), (v, i) => from(part.min[i % 2]!, part.max[i % 2]!, v)),
	}))

	const triangles = new Uint32Array(parts.reduce((sum, part) => sum + part.points, 0))
	const next = { points: 0, lines: 0, triangles: 0 }
	const take = (kind: keyof typeof next, amount: number): [number, number] => {
		const start = next[kind]
		next[kind] += amount
		return [start, amount]
	}
	const spans = meshes.map((mesh, i): MeshSpan => {
		const own = opened.filter((part) => part.mesh === i)
		let to = next.triangles
		for (const { points } of own) {
			triangles.set(points, to)
			to += points.length
		}
		return {
			points: take("points", mesh.points),
			lines: take("lines", mesh.lines),
			triangles: take("triangles", to - next.triangles),
			shapes: [],
		}
	})
	return { positions, joints, weights, lines, triangles, meshes: spans, parts: opened, bones, min, max }
}

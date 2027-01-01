import type { Look } from "./looks"
import type { Vec } from "./matrix"
import type { MeshSpan, Model, Part } from "./mesh"
import type { Bone } from "./model-file"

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

export const SAMPLE = {
	name: "茜犬",
	title: "茜犬-Akane-",
	maker: "minto_akayama（山野重工赤山派閥独立支部）",
	page: "https://booth.pm/ja/items/8861598",
	license: "https://creativecommons.org/publicdomain/zero/1.0/deed.ja",
}

interface Header {
	bones: Bone[]
	min: Vec
	max: Vec
	points: number
	lines: number
	parts: { name: string; corners: number; pairs: number; min: number[]; max: number[] }[]
}

export const PLACE_STEPS = 16_383
export const UV_STEPS = 4095

const totals = (values: Int32Array, width: number) => {
	for (let i = width; i < values.length; i++) values[i]! += values[i - width]!
	return values
}
const scaled = (values: Int32Array, { min, max }: { min: number[]; max: number[] }, steps: number) =>
	Float32Array.from(values, (value, i) => {
		const k = i % min.length
		return min[k]! + (value / steps) * (max[k]! - min[k]!)
	})
function seen(values: Int32Array) {
	let next = 0
	return values.map((behind) => {
		const value = next - behind
		next = Math.max(next, value + 1)
		return value
	})
}
function joined(lists: Uint32Array[]) {
	const whole = new Uint32Array(lists.reduce((sum, { length }) => sum + length, 0))
	let at = 0
	for (const list of lists) {
		whole.set(list, at)
		at += list.length
	}
	return whole
}

export function openMannequin(data: ArrayBuffer): Model {
	const size = new DataView(data).getUint32(0, true)
	const header: Header = JSON.parse(new TextDecoder().decode(new Uint8Array(data, 4, size)))
	const { bones, min, max, points: count, lines: edges } = header
	let at = 4 + size
	const bytes = (length: number) => new Uint8Array(data, (at += length) - length, length)
	const planes = (length: number) => {
		const [low, high] = [bytes(length), bytes(length)]
		return Int32Array.from(low, (value, i) => {
			const folded = value | (high[i]! << 8)
			return folded & 1 ? -(folded + 1) / 2 : folded / 2
		})
	}
	const columns = () => {
		const flat = bytes(count * 4)
		return Uint8Array.from(flat, (_, i) => flat[(i % 4) * count + Math.floor(i / 4)]!)
	}

	const positions = scaled(totals(planes(count * 3), 3), { min, max }, PLACE_STEPS)
	const joints = Uint16Array.from(columns())
	const weights = columns()
	const starts = totals(planes(edges), 1)
	const reaches = planes(edges)
	const lines = Uint32Array.from({ length: edges * 2 }, (_, i) => {
		const from = starts[i >> 1]!
		return i % 2 ? from + reaches[i >> 1]! : from
	})
	const parts = header.parts.map((part): Part => {
		const order = seen(planes(part.corners))
		const seats = totals(planes(part.pairs), 1)
		const uvs = scaled(totals(planes(part.pairs * 2), 2), part, UV_STEPS)
		return {
			name: part.name,
			mesh: 0,
			points: Uint32Array.from(order, (pair) => seats[pair]!),
			uvs: Float32Array.from({ length: part.corners * 2 }, (_, i) => uvs[order[i >> 1]! * 2 + (i % 2)]!),
		}
	})
	const triangles = joined(parts.map(({ points }) => points))
	const whole: MeshSpan = {
		points: [0, count],
		lines: [0, lines.length],
		triangles: [0, triangles.length],
		shapes: [],
	}
	return { positions, joints, weights, lines, triangles, meshes: [whole], parts, bones, min, max }
}

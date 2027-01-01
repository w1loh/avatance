import { fromQuaternion, multiply, scaling, translation, type Mat, type Vec } from "../matrix"
import { between, type Quat } from "../quaternion"
import { seek } from "../seek"
import { perform, type Performance } from "./perform"

interface Node {
	name?: string
	children?: number[]
	translation?: Vec
	rotation?: Quat
	scale?: Vec
	matrix?: number[]
}
interface Gltf {
	nodes?: Node[]
	accessors?: {
		bufferView?: number
		byteOffset?: number
		componentType: number
		normalized?: boolean
		count: number
		type: string
	}[]
	bufferViews?: { byteOffset?: number; byteStride?: number }[]
	animations?: {
		name?: string
		channels: { sampler: number; target: { node?: number; path: string } }[]
		samplers: { input: number; output: number; interpolation?: string }[]
	}[]
	extensions?: { VRMC_vrm_animation?: { humanoid?: { humanBones?: Record<string, { node: number }> } } }
}
interface Track {
	times: number[]
	values: number[][]
	step: boolean
}

const WIDTH: Record<string, number> = { SCALAR: 1, VEC3: 3, VEC4: 4 }
const KINDS: Record<number, [size: number, scale: number, read: (view: DataView, at: number) => number]> = {
	5120: [1, 127, (view, at) => view.getInt8(at)],
	5121: [1, 255, (view, at) => view.getUint8(at)],
	5122: [2, 32767, (view, at) => view.getInt16(at, true)],
	5123: [2, 65535, (view, at) => view.getUint16(at, true)],
	5126: [4, 1, (view, at) => view.getFloat32(at, true)],
}

function open(data: Uint8Array): { gltf: Gltf; body: DataView } {
	const view = new DataView(data.buffer, data.byteOffset, data.byteLength)
	if (data.length < 20 || view.getUint32(0, true) !== 0x46546c67) throw new Error("GLB 形式ではありません。")
	const size = view.getUint32(12, true)
	const gltf = JSON.parse(new TextDecoder().decode(data.subarray(20, 20 + size)))
	return { gltf, body: new DataView(data.buffer, data.byteOffset + Math.min(28 + size, data.length)) }
}

function numbers({ accessors, bufferViews }: Gltf, body: DataView, index: number): number[][] {
	const { bufferView, byteOffset = 0, componentType, count, type, normalized } = accessors![index]!
	const [size, scale, read] = KINDS[componentType] ?? []
	const width = WIDTH[type]
	if (!size || !width || bufferView === undefined) throw new Error("対応していない形式のデータを含んでいます。")
	const { byteOffset: start = 0, byteStride = size * width } = bufferViews![bufferView]!
	if (count * Math.max(byteStride, 1) > body.byteLength + byteStride) throw new Error("ファイルが壊れています。")
	return Array.from({ length: count }, (_, i) =>
		Array.from({ length: width }, (_, k) => {
			const value = read!(body, start + byteOffset + i * byteStride + k * size)
			return normalized ? Math.max(value / scale!, -1) : value
		}),
	)
}

function valueOf({ times, values, step }: Track, time: number, turning: boolean): number[] {
	const low = seek(times.length, (i) => times[i]!, time)
	const [a, b] = [values[low]!, values[low + 1]]
	if (step || !b || time <= times[low]!) return a
	const share = (time - times[low]!) / (times[low + 1]! - times[low]!)
	return turning ? between(a as Quat, b as Quat, share) : a.map((v, i) => v + (b[i]! - v) * share)
}

export function readGltfMotions(data: Uint8Array): [name: string, Performance][] {
	const { gltf, body } = open(data)
	const nodes = gltf.nodes ?? []
	const parents = new Map(nodes.flatMap(({ children = [] }, i) => children.map((c) => [c, i] as const)))
	const human = gltf.extensions?.VRMC_vrm_animation?.humanoid?.humanBones
	const named = human && new Map(Object.entries(human).map(([name, { node }]) => [node, name]))
	const worlds = (tracks?: Map<string, Track>, time = 0) => {
		const known = new Map<number, Mat>()
		return function world(index: number, depth = 0): Mat {
			const cached = known.get(index)
			if (cached) return cached
			if (depth > 256) throw new Error("ファイルが壊れています。")
			const { matrix, translation: t = [0, 0, 0], rotation = [0, 0, 0, 1], scale = [1, 1, 1] } = nodes[index]!
			const value = <T extends number[]>(path: string, rest: T) => {
				const track = tracks?.get(`${index}/${path}`)
				return track ? (valueOf(track, time, path === "rotation") as T) : rest
			}
			const own = matrix
				? Float64Array.from(matrix)
				: multiply(
						multiply(translation(value("translation", t)), fromQuaternion(value("rotation", rotation))),
						scaling(value("scale", scale)),
					)
			const parent = parents.get(index)
			const out = parent === undefined ? own : multiply(world(parent, depth + 1), own)
			known.set(index, out)
			return out
		}
	}
	const rest = worlds()
	const order: number[] = []
	const visit = (index: number) => {
		if (order.length > nodes.length) throw new Error("ファイルが壊れています。")
		order.push(index)
		nodes[index]?.children?.forEach(visit)
	}
	nodes.forEach((_, i) => parents.has(i) || visit(i))
	const seats = new Map(order.map((node, seat) => [node, seat]))
	const bones = order.map((node) => {
		const m = rest(node)
		return {
			name: named ? (named.get(node) ?? "") : (nodes[node]!.name ?? ""),
			parent: seats.get(parents.get(node) ?? -1) ?? -1,
			position: [m[12]!, m[13]!, m[14]!] as Vec,
		}
	})
	return (gltf.animations ?? []).flatMap(({ name = "", channels, samplers }): [string, Performance][] => {
		const tracks = new Map(
			channels
				.filter(({ target }) => target.node !== undefined && target.path !== "weights")
				.map(({ sampler, target }): [string, Track] => {
					const { input, output, interpolation } = samplers[sampler]!
					const all = numbers(gltf, body, output)
					const values = interpolation === "CUBICSPLINE" ? all.filter((_, i) => i % 3 === 1) : all
					const times = numbers(gltf, body, input).flat()
					return [`${target.node}/${target.path}`, { times, values, step: interpolation === "STEP" }]
				}),
		)
		const length = Math.max(0, ...[...tracks.values()].map(({ times }) => times.at(-1) ?? 0))
		const at = (time: number) => {
			const world = worlds(tracks, time)
			return (bone: number) => world(order[bone]!)
		}
		return tracks.size ? [[name, perform({ bones, rest: (bone) => rest(order[bone]!), length, at })]] : []
	})
}

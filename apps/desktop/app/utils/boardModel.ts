import { BOARD_WIDTH, type BoardLayout, type BoardSize, bodySlab, boundsOf, channels } from "../../shared/board"
import type { Look } from "./looks"
import type { Vec } from "./matrix"
import type { Model } from "./mesh"

export const FACE = { name: "face", texture: 0 }
const BODY = "body"

export function boardModel(size: BoardSize): Model {
	const [x, y] = [BOARD_WIDTH / 2, (BOARD_WIDTH * size.height) / size.width / 2]
	const slab = bodySlab(size, -1)
	const first = slab.positions.length / 3
	const face = [-1, 1].flatMap((v) => [-1, 1].flatMap((h) => [h * x, v * y, 0]))
	const positions = Float32Array.from([...slab.positions, ...face])
	const count = positions.length / 3
	const quad = [0, 1, 3, 0, 3, 2]
	const front = quad.map((i) => first + i)
	const lines = [...slab.edges, ...[0, 1, 1, 3, 3, 2, 2, 0].map((i) => first + i)]
	const triangles = [...slab.triangles, ...front]
	const { min, max } = boundsOf(slab.positions)
	return {
		positions,
		joints: new Uint16Array(count * 4),
		weights: Uint8Array.from({ length: count * 4 }, (_, i) => (i % 4 ? 0 : 255)),
		lines: Uint32Array.from(lines),
		triangles: Uint32Array.from(triangles),
		meshes: [{ points: [0, count], lines: [0, lines.length], triangles: [0, triangles.length], shapes: [] }],
		parts: [
			{
				name: BODY,
				mesh: 0,
				points: Uint32Array.from(slab.triangles),
				uvs: new Float32Array(slab.triangles.length * 2),
			},
			{
				name: FACE.name,
				mesh: 0,
				points: Uint32Array.from(front),
				uvs: Float32Array.from(quad.flatMap((i) => [i & 1, 1 - (i >> 1)])),
			},
		],
		bones: [{ name: "", parent: -1, position: [0, 0, 0] }],
		min: min as Vec,
		max: [max[0]!, max[1]!, 0],
	}
}

const rgb = (hex: string) => channels(hex).map((v) => v / 255) as Vec

export function boardLooks({ body }: BoardLayout): Map<string, Look> {
	const look = (color: Vec, texture: number | null): Look => ({
		color: [...color, 1],
		alpha: texture !== null,
		cutoff: 0,
		texture,
	})
	return new Map([
		[BODY, look(rgb(body), null)],
		[FACE.name, look([1, 1, 1], FACE.texture)],
	])
}

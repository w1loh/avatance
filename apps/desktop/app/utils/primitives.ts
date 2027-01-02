import { BUILTIN } from "../../shared/types"
import { identity, transform } from "./matrix"
import type { FileMesh, ModelFile } from "./model-file"

const METERS = 100
const HALF = 0.5
const SIDES = 24
const RINGS = 6

type Corner = [x: number, y: number, z: number, u: number, v: number]
type Face = Corner[]
type Point = [x: number, y: number, z: number]

const quad = (a: Point, b: Point, c: Point, d: Point): Face => [
	[...a, 0, 0],
	[...b, 1, 0],
	[...c, 1, 1],
	[...d, 0, 1],
]
const cube = (): Face[] =>
	[-HALF, HALF].flatMap((s) => [
		quad([s, -HALF, -HALF], [s, -HALF, HALF], [s, HALF, HALF], [s, HALF, -HALF]),
		quad([-HALF, s, -HALF], [HALF, s, -HALF], [HALF, s, HALF], [-HALF, s, HALF]),
		quad([-HALF, -HALF, s], [HALF, -HALF, s], [HALF, HALF, s], [-HALF, HALF, s]),
	])

function spun(rows: [radius: number, height: number][]): Face[] {
	const at = ([radius, height]: [number, number], side: number, v: number): Corner => {
		const turn = (side / SIDES) * 2 * Math.PI
		return [Math.cos(turn) * radius, height, Math.sin(turn) * radius, side / SIDES, v]
	}
	return rows.slice(1).flatMap((upper, i) => {
		const lower = rows[i]!
		const [low, high] = [i / (rows.length - 1), (i + 1) / (rows.length - 1)]
		return Array.from({ length: SIDES }, (_, side) => [
			at(lower, side, low),
			at(lower, side + 1, low),
			at(upper, side + 1, high),
			at(upper, side, high),
		])
	})
}
const ball = (stretch: number): [number, number][] =>
	[-1, 1].flatMap((end) =>
		Array.from({ length: RINGS + 1 }, (_, i): [number, number] => {
			const angle = ((end < 0 ? i - RINGS : i) / RINGS) * (Math.PI / 2)
			return [Math.cos(angle) * HALF, Math.sin(angle) * HALF + end * stretch]
		}),
	)

const SHAPES: Record<string, () => Face[]> = {
	10202: cube,
	10206: () =>
		spun([
			[0, -1],
			[HALF, -1],
			[HALF, 1],
			[0, 1],
		]),
	10207: () => spun(ball(0)),
	10208: () => spun(ball(HALF)),
	10209: () => [quad([-5, 0, -5], [5, 0, -5], [5, 0, 5], [-5, 0, 5])],
	10210: () => [quad([-HALF, -HALF, 0], [HALF, -HALF, 0], [HALF, HALF, 0], [-HALF, HALF, 0])],
}

function meshOf(id: string, faces: Face[]): FileMesh {
	const vertices = faces.flat()
	return {
		id,
		surface: {
			points: vertices.flatMap(([x, y, z]) => [-x, y, z]),
			corners: faces.flatMap((face, i) => face.map((_, k) => (k === 3 ? -(i * 4 + k) - 1 : i * 4 + k))),
			slots: [0],
			uvOf: (vertex) => [vertices[vertex]![3], vertices[vertex]![4]],
		},
		matrix: identity(),
		path: [id],
		materials: [""],
		order: [0],
		node: 0,
		skin: null,
		shapes: [],
	}
}

export const isBuiltin = (path: string) => path === BUILTIN.path

export const openBuiltin = (): ModelFile => ({
	meshes: Object.entries(SHAPES).map(([id, faces]) => meshOf(id, faces())),
	bones: [{ name: "", parent: -1, position: transform(identity(), 0, 0, 0), world: identity() }],
	collapsed: false,
	named: false,
	unit: METERS,
})

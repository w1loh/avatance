import { floatCurves } from "../../../shared/unity-clip"
import { valueAt } from "../clip"
import type { Vec } from "../matrix"
import { axisTurn, rotate, times, unit, type Quat } from "../quaternion"
import { bodyOf, JOINTS, MUSCLES, type Root } from "./muscles"
import type { Performance } from "./perform"

const MAX_KEYS = 100_000
const ANIMATOR = "95"
const ROOT = /^Root[TQ]\.[xyzw]$/

const setting = (text: string, name: string) => {
	const value = Number(text.match(new RegExp(`^ {4}${name}: (\\S+)`, "m"))?.[1])
	return Number.isFinite(value) ? value : undefined
}

export function readAnimMotions(text: string): [name: string, Performance][] {
	const curves = new Map(
		floatCurves(
			text,
			MAX_KEYS,
			(attribute, type) => type === ANIMATOR && (MUSCLES.has(attribute) || ROOT.test(attribute)),
		).map(({ attribute, keys }) => [attribute, keys]),
	)
	if (![...curves.keys()].some((name) => MUSCLES.has(name)))
		throw new Error("人型のアニメーションではありません。表情や物の動きだけのファイルには対応していません。")
	const start = setting(text, "m_StartTime") ?? 0
	const last = Math.max(...[...curves.values()].map((keys) => keys.at(-4) ?? 0))
	const stop = setting(text, "m_StopTime") ?? last
	const value = (name: string, time: number, rest = 0) => {
		const keys = curves.get(name)
		return keys ? valueAt(keys, time) : rest
	}
	const rootAt = (time: number): Root => {
		const [x, y, z] = ["x", "y", "z"].map((axis) => value(`RootT.${axis}`, time, axis === "y" ? 1 : 0)) as Vec
		const [a, b, c, w] = ["x", "y", "z", "w"].map((axis) => value(`RootQ.${axis}`, time, axis === "w" ? 1 : 0))
		return { place: [-x, y, z], turn: unit([a!, -b!, -c!, w!] as Quat) }
	}
	const [x, , z] = rotate(rootAt(start).turn, [0, 0, 1])
	const straight = axisTurn([0, 1, 0], setting(text, "m_KeepOriginalOrientation") ? 0 : -Math.atan2(x, z))
	const at = (time: number) => {
		const { place, turn } = rootAt(start + time)
		return bodyOf((name) => value(name, start + time), {
			place: rotate(straight, place),
			turn: times(straight, turn),
		})
	}
	return [["", { length: Math.max(stop - start, 0), joints: JOINTS, left: [1, 0, 0], at }]]
}

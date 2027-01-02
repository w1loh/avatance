import { expect, it } from "vitest"
import type { Vec } from "../app/utils/matrix"
import { rotate } from "../app/utils/quaternion"
import { closing } from "../scripts/arms"

const aim = (degrees: number, side = 1): Vec => {
	const angle = (degrees * Math.PI) / 180
	return [Math.sin(angle) * side, -Math.cos(angle), 0]
}
const closed = (arm: Vec) => rotate(closing(arm), arm)
const openness = ([x]: Vec) => (Math.asin(Math.abs(x)) * 180) / Math.PI

it("開いて下げた腕を、左右とも体に寄せる", () => {
	for (const side of [1, -1]) {
		const arm = closed(aim(40, side))
		expect(openness(arm)).toBeCloseTo(22)
		expect(Math.sign(arm[0])).toBe(side)
	}
})

it("体に近い腕、横に伸ばした腕、上げた腕は変えない", () => {
	for (const degrees of [0, 10, 90, 150]) {
		closed(aim(degrees)).forEach((v, i) => expect(v).toBeCloseTo(aim(degrees)[i]!))
	}
})

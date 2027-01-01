import { expect, it } from "vitest"
import { findBox } from "../app/utils/portrait"

it("描いた部分を中央に収める正方形を求める", () => {
	const image = { data: new Uint8ClampedArray(20 * 20 * 4), width: 20, height: 20 }
	expect(findBox(image)).toBeNull()
	for (const [x, y] of [
		[4, 2],
		[7, 11],
	])
		image.data[(y! * 20 + x!) * 4 + 3] = 1
	const { x, y, side } = findBox(image)!
	expect(side).toBeCloseTo(10.6)
	expect(x + side / 2).toBeCloseTo(6)
	expect(y + side / 2).toBeCloseTo(7)
})

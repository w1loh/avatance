import { expect, it } from "vitest"
import { closeupOfFace, findBox } from "../app/utils/portrait"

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

it("頭の骨に付いた頂点から顔の範囲を求める", () => {
	const model = {
		positions: new Float32Array([0, 1, 0, 0, 1.6, 0, 0, 1.7, 0, 0, 1.8, 0, 0, 9, 0]),
		joints: new Uint16Array([0, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0, 0, 0, 0, 0]),
		weights: new Uint8Array(20).map((_, i) => (i % 4 ? 0 : 255)),
	}
	const rig = { joints: new Map([["head", [0, 1.5, 0]]]), roles: [undefined, "head"] } as Parameters<
		typeof closeupOfFace
	>[1]
	const { center, half } = closeupOfFace(model, rig)!
	expect(center[1]).toBeGreaterThan(1.5)
	expect(center[1]).toBeLessThan(1.8)
	expect(half).toBeLessThan(0.3)
	expect(closeupOfFace(model, { ...rig, joints: new Map() })).toBeNull()
	expect(closeupOfFace(model, { ...rig, roles: [] })).toBeNull()
})

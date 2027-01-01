import { readFileSync } from "node:fs"
import { join } from "node:path"
import { gunzipSync } from "node:zlib"
import { expect, it } from "vitest"
import { rigOf } from "../app/utils/humanoid"
import { LOOKS, openMannequin } from "../app/utils/mannequin"

it("同梱の見本は人型として読み込める", () => {
	const data = gunzipSync(readFileSync(join(import.meta.dirname, "../public/akane/model.bin")))
	const model = openMannequin(new Uint8Array(data).buffer)
	const count = model.positions.length / 3
	expect(new Set(rigOf(model.bones)?.roles.filter(Boolean)).size).toBeGreaterThanOrEqual(19)
	expect(model.triangles.length / 3).toBe(37_561)
	expect(model.triangles.every((i) => i < count)).toBe(true)
	expect(model.lines.every((i) => i < count)).toBe(true)
	expect(model.joints.every((i) => i < model.bones.length)).toBe(true)
	expect(model.parts.every(({ name }) => name in LOOKS)).toBe(true)
	expect(model.max[1] - model.min[1]).toBeGreaterThan(1.2)
})

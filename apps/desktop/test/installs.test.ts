import { expect, it } from "vitest"
import { needsReview } from "../app/utils/installs"
import type { InstallItem, InstallPlan } from "../shared/types"

const plan = (kinds: InstallItem["kind"][], change: Partial<InstallPlan> = {}): InstallPlan => ({
	id: "p",
	items: kinds.map((kind, i) => ({ kind, path: `Assets/${i}` })),
	leftover: [],
	size: 0,
	hasScripts: false,
	...change,
})

it("追加のみの導入は確認を省き、判断が必要な導入は確認する", () => {
	expect(needsReview(plan(["folder", "add", "same"]))).toBe(false)
	for (const kind of ["old", "edited", "managed", "conflict"] as const)
		expect(needsReview(plan(["add", kind]))).toBe(true)
	expect(needsReview(plan(["folder", "same"]))).toBe(true)
	expect(needsReview(plan(["add"], { hasScripts: true }))).toBe(true)
	expect(needsReview(plan(["add"], { leftover: ["Assets/a"] }))).toBe(true)
})

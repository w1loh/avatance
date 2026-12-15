import { describe, expect, it } from "vitest"
import { share } from "../app/utils/share"

describe("取得したデータの共有", () => {
	it("変更のない部分は以前のオブジェクトを使う", () => {
		const old = {
			items: [
				{ id: "a", tags: ["x"] },
				{ id: "b", tags: [] },
			],
			count: 2,
		}
		const next = share(old, {
			items: [
				{ id: "b", tags: [] },
				{ id: "a", tags: ["y"] },
			],
			count: 2,
		})
		expect(next).not.toBe(old)
		expect(next.items[0]).toBe(old.items[1])
		expect(next.items[1]).not.toBe(old.items[0])
		expect(next).toEqual({
			items: [
				{ id: "b", tags: [] },
				{ id: "a", tags: ["y"] },
			],
			count: 2,
		})
	})
	it("すべて同じ場合は以前のオブジェクトをそのまま返す", () => {
		const old = { a: [1, 2], b: { c: null } }
		expect(share(old, { a: [1, 2], b: { c: null } })).toBe(old)
	})
	it("項目の増減と型の違いを反映する", () => {
		expect(share({ a: 1 }, { a: 1, b: 2 })).toEqual({ a: 1, b: 2 })
		expect(share({ a: 1, b: 2 }, { a: 1 })).toEqual({ a: 1 })
		expect(share([1, 2], [1])).toEqual([1])
		expect(share(null, { a: 1 })).toEqual({ a: 1 })
		expect(share({ a: [1] }, { a: "1" })).toEqual({ a: "1" })
	})
})

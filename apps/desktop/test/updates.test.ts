import { afterAll, beforeEach, expect, it, vi } from "vitest"
import { version } from "../package.json"
import { UserError } from "../server/lib/errors"

const fetchJson = vi.fn()
vi.mock("../server/lib/remote", () => ({
	fetchJson: async (...args: unknown[]) => {
		const body = await fetchJson(...args)
		if (body instanceof Error) throw body
		return body
	},
}))
const { checkUpdate, isNewer, releaseUrl } = await import("../server/lib/updates")

const release = (tag: string, url = `https://github.com/w1loh/avatance/releases/tag/${tag}`) => ({
	tag_name: tag,
	html_url: url,
})

let now = Date.now()
vi.useFakeTimers({ toFake: ["Date"] })
afterAll(() => vi.useRealTimers())
beforeEach(() => {
	fetchJson.mockReset()
	now += 2 * 60 * 60 * 1000
	vi.setSystemTime(now)
})
const later = (ms: number) => vi.setSystemTime((now += ms))

it("バージョンを数値で比較する", () => {
	expect(isNewer("0.10.0", "0.9.9")).toBe(true)
	expect(isNewer("1.0.0", "1.0.0")).toBe(false)
	expect(isNewer("0.1.0", "0.2.0")).toBe(false)
})

it("新しいバージョンを検出し、公開ページの URL を返す", async () => {
	fetchJson.mockResolvedValue(release("v99.0.0"))
	expect(await checkUpdate(true)).toEqual({ latest: "99.0.0", newer: true, notes: null })
	expect(releaseUrl()).toBe("https://github.com/w1loh/avatance/releases/tag/v99.0.0")
	expect(await checkUpdate()).toEqual({ latest: "99.0.0", newer: true, notes: null })
	expect(fetchJson).toHaveBeenCalledTimes(1)
})

it("強制の確認も1分以内は取得しない", async () => {
	fetchJson.mockResolvedValue(release("v99.0.0"))
	await checkUpdate(true)
	later(30 * 1000)
	await checkUpdate(true)
	expect(fetchJson).toHaveBeenCalledTimes(1)
	later(31 * 1000)
	await checkUpdate(true)
	expect(fetchJson).toHaveBeenCalledTimes(2)
})

it("同じバージョンと未公開は新しいバージョンとしない", async () => {
	fetchJson.mockResolvedValue(release(`v${version}`))
	expect((await checkUpdate(true)).newer).toBe(false)
	expect(() => releaseUrl()).toThrow("新しいバージョンはありません。")
	later(2 * 60 * 1000)
	fetchJson.mockResolvedValue(new UserError("更新情報が公開されていません（HTTP 404）。", 404))
	expect(await checkUpdate(true)).toEqual({ latest: null, newer: false, notes: null })
})

it("リリースノートの改行をそろえ、空のものは返さない", async () => {
	fetchJson.mockResolvedValue({ ...release("v99.0.0"), body: "## 修正\r\n\r\n- A\r\n" })
	expect((await checkUpdate(true)).notes).toBe("## 修正\n\n- A")
	later(2 * 60 * 1000)
	fetchJson.mockResolvedValue({ ...release("v99.0.0"), body: "  " })
	expect((await checkUpdate(true)).notes).toBeNull()
})

it("想定外の応答は受け付けない", async () => {
	for (const body of [release("v1.0"), release("v99.0.0", "https://example.com/a"), { tag_name: 1 }, null]) {
		fetchJson.mockResolvedValue(body)
		await expect(checkUpdate(true)).rejects.toThrow("更新情報を読み取れません。")
		later(2 * 60 * 1000)
	}
})

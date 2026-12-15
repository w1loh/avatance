import { afterEach, describe, expect, it, vi } from "vitest"
import { isDrivePath, isInside } from "../server/lib/paths"
import { fetchImage, fetchText } from "../server/lib/remote"

const resolved: Record<string, string[]> = { "inside.example.com": ["93.184.216.34", "10.0.0.5"] }
vi.mock("node:dns/promises", () => ({
	lookup: async (host: string) =>
		(resolved[host] ?? ["93.184.216.34"]).map((address) => ({ address, family: address.includes(":") ? 6 : 4 })),
}))

const START = "https://example.github.io/a.json"
const serve = (pages: Record<string, Response>) => {
	const opened: string[] = []
	vi.stubGlobal("fetch", async (url: string) => {
		opened.push(url)
		return pages[url] ?? new Response(null, { status: 404 })
	})
	return opened
}
const moved = (location: string) => new Response(null, { status: 302, headers: { location } })

afterEach(() => vi.unstubAllGlobals())

describe("公開先からの取得", () => {
	it("https の転送に従う", async () => {
		serve({
			[START]: moved("/b.json"),
			"https://example.github.io/b.json": moved("https://cdn.example.com/c.json"),
			"https://cdn.example.com/c.json": new Response("内容"),
		})
		expect(await fetchText(START)).toBe("内容")
	})
	it.each(["http://127.0.0.1:47610/api/state", "http://example.com/a.json", "file:///C:/a.json"])(
		"%s への転送には接続しない",
		async (to) => {
			const opened = serve({ [START]: moved(to) })
			await expect(fetchText(START)).rejects.toThrow("https 以外")
			expect(opened).toEqual([START])
		},
	)
	it("転送の繰り返しと、大きすぎる内容を拒否する", async () => {
		serve({ [START]: moved(START) })
		await expect(fetchText(START)).rejects.toThrow("転送回数")
		serve({ [START]: new Response("x".repeat(8 * 1024 * 1024 + 1)) })
		await expect(fetchText(START)).rejects.toThrow("大きすぎます")
	})
	it.each(["127.0.0.1", "localhost", "192.168.0.1", "[::1]", "[::ffff:10.0.0.1]"])(
		"%s への転送には接続しない",
		async (host) => {
			const opened = serve({ [START]: moved(`https://${host}/a.json`) })
			await expect(fetchText(START)).rejects.toThrow("ローカルネットワーク")
			expect(opened).toEqual([START])
		},
	)
	it("名前解決の結果がローカルネットワークを含む場合は接続しない", async () => {
		const opened = serve({ [START]: moved("https://inside.example.com/a.json") })
		await expect(fetchText(START)).rejects.toThrow("ローカルネットワーク")
		expect(opened).toEqual([START])
	})
	it("画像の取得では画像として通知する", async () => {
		serve({})
		await expect(fetchImage(START)).rejects.toThrow("画像が公開されていません")
	})
})

describe("パスの検査", () => {
	it("フォルダの外を区別する", () => {
		expect(isInside("C:\\a", "C:\\a\\b")).toBe(true)
		expect(isInside("C:\\a", "C:\\a\\..b")).toBe(true)
		expect(isInside("C:\\a", "C:\\ab")).toBe(false)
		expect(isInside("C:\\a", "D:\\a\\b")).toBe(false)
		expect(isInside("C:\\a", "C:\\a\\..\\b")).toBe(false)
	})
	it("ドライブから始まる場所だけを受け付ける", () => {
		expect(isDrivePath("C:\\a")).toBe(true)
		expect(isDrivePath("\\\\server\\a")).toBe(false)
	})
})

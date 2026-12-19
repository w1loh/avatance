import { rmSync } from "node:fs"
import { join } from "node:path"
import { afterEach, beforeEach, expect, it, vi } from "vitest"
import { Library } from "../server/lib/library"
import { Seller } from "../server/lib/seller"
import { stream, tempDir, unityPackage } from "./fixtures"

const ACCOUNT = "0123456789abcdef0123456789abcdef"
const vault = {
	protect: async (data: Buffer) => `sealed:${data.toString("base64")}`,
	unprotect: async (data: string) => Buffer.from(data.replace("sealed:", ""), "base64"),
}

interface Call {
	method: string
	url: string
	auth: string | null
	body: unknown
}

let dir: string
let lib: Library
let seller: Seller
let calls: Call[]
let scripts: string[]
let failUpload: boolean
let uploaded: Record<string, string>

const json = (result: unknown, status = 200) =>
	new Response(JSON.stringify({ success: status < 400, result, errors: status < 400 ? [] : [{ message: "x" }] }), {
		status,
	})

const fake: typeof fetch = async (input, init) => {
	const url = input instanceof Request ? input.url : input.toString()
	const method = init?.method ?? "GET"
	const body = init?.body
	const auth = (init?.headers as Record<string, string> | undefined)?.authorization ?? null
	calls.push({ method, url, auth, body: typeof body === "string" ? JSON.parse(body) : body })
	const path = url.replace("https://api.cloudflare.com/client/v4", "")
	if (url.endsWith("/oauth2/token")) {
		const form = body as URLSearchParams
		if (form.get("grant_type") === "authorization_code" && form.get("code") !== "good")
			return new Response("{}", { status: 400 })
		return new Response(
			JSON.stringify({ access_token: `access-${calls.length}`, refresh_token: "refresh-1", expires_in: 3600 }),
		)
	}
	if (url.endsWith("/oauth2/revoke")) return new Response("{}")
	if (path === "/accounts") return json([{ id: ACCOUNT, name: "Shop" }])
	if (path === `/accounts/${ACCOUNT}`) return json({ id: ACCOUNT, name: "Shop" })
	if (path === `/accounts/${ACCOUNT}/workers/subdomain`)
		return method === "PUT"
			? json({ subdomain: (JSON.parse(body as string) as { subdomain: string }).subdomain })
			: json(null, 404)
	if (path === `/accounts/${ACCOUNT}/workers/scripts`) return json(scripts.map((id) => ({ id })))
	if (path.endsWith("/assets-upload-session")) {
		const manifest = (JSON.parse(body as string) as { manifest: Record<string, { hash: string }> }).manifest
		const hashes = Object.values(manifest)
			.map((m) => m.hash)
			.filter((h) => !uploaded[h])
		return json({ jwt: "session-jwt", buckets: hashes.length ? [hashes] : [] })
	}
	if (path.includes("/workers/assets/upload")) {
		if (failUpload) return json(null, 500)
		for (const [hash, part] of (body as FormData).entries()) uploaded[hash] = await (part as File).text()
		return json({ jwt: "completion-jwt" }, 201)
	}
	if (method === "PUT" && path === `/accounts/${ACCOUNT}/workers/scripts/shop-index`) {
		scripts.push("shop-index")
		return json({})
	}
	if (path.endsWith("/subdomain")) return json({ enabled: true })
	return json(null, 404)
}

const connect = async () => {
	const url = new URL(seller.hosting.begin(47698))
	await seller.hosting.finish(url.searchParams.get("state")!, "good")
	return url
}

beforeEach(async () => {
	vi.stubEnv("AVATANCE_CLOUDFLARE_CLIENT_ID", "client-1")
	dir = tempDir()
	calls = []
	scripts = []
	uploaded = {}
	failUpload = false
	lib = new Library(join(dir, "lib"))
	seller = new Seller(
		lib,
		vault,
		async () => "",
		async () => Buffer.alloc(0),
		fake,
	)
	await seller.profile.save({
		name: "ショップ",
		author: "作者",
		prefix: "com.example",
		url: "",
		output: join(dir, "out"),
	})
})
afterEach(() => {
	vi.unstubAllEnvs()
	lib.close()
	rmSync(dir, { recursive: true, force: true })
})

it("PKCE と使い捨ての state で連携し、トークンを暗号化して保存する", async () => {
	const url = await connect()
	expect(url.origin + url.pathname).toBe("https://dash.cloudflare.com/oauth2/auth")
	expect(url.searchParams.get("code_challenge_method")).toBe("S256")
	expect(url.searchParams.get("redirect_uri")).toBe("http://127.0.0.1:47698/oauth/cloudflare")
	const token = calls.find((c) => c.url.endsWith("/oauth2/token"))!.body as URLSearchParams
	expect(token.get("code_verifier")).toMatch(/^[\w-]{43,}$/)
	expect(lib.setting("sellerCloudflare")).not.toContain("access-")
	expect(seller.overview()).toMatchObject({ hostingAvailable: true, hosting: { accountId: null, url: null } })
	await expect(seller.hosting.finish(url.searchParams.get("state")!, "good")).rejects.toThrow("期限切れ")
	await expect(seller.hosting.finish("other", "good")).rejects.toThrow("期限切れ")
})

it("期限の切れた state は受け付けない", async () => {
	vi.useFakeTimers()
	const url = new URL(seller.hosting.begin(47698))
	vi.advanceTimersByTime(11 * 60_000)
	await expect(seller.hosting.finish(url.searchParams.get("state")!, "good")).rejects.toThrow("期限切れ")
	vi.useRealTimers()
})

it("公開先を設定し、書き出しと同時に差分だけを公開する", async () => {
	await connect()
	await expect(seller.hosting.configure({ accountId: ACCOUNT, worker: "shop-index" })).rejects.toThrow("サブドメイン")
	expect(await seller.hosting.configure({ accountId: ACCOUNT, subdomain: "shop", worker: "shop-index" })).toBe(
		"https://shop-index.shop.workers.dev/",
	)
	expect(seller.profile.get()?.url).toBe("https://shop-index.shop.workers.dev/")
	const key = await seller.keys.add("鍵")
	await seller.keys.backup(key, "十二文字以上の合言葉 test")
	const item = seller.catalog.addItem({ name: "Outfit" })
	const id = seller.catalog.addVariant(item, { name: "standard" })
	const pkg = await unityPackage({ "Assets/a.png": "a" })
	const { hash } = await lib.files.importStream(stream(pkg), "a.unitypackage")
	seller.drafts.save(id, {
		version: "1.0.0",
		files: [{ sha256: hash, url: "https://manage.booth.pm/items/10/downloadables/1" }],
	})
	await seller.drafts.checkAll()

	expect((await seller.publisher.export()).hosted).toEqual({ ok: true, message: null })
	const script = calls.find((c) => c.method === "PUT" && c.url.endsWith("/scripts/shop-index"))!
	const metadata = JSON.parse(await ((script.body as FormData).get("metadata") as Blob).text())
	expect(metadata.assets.jwt).toBe("completion-jwt")
	expect(Object.keys(uploaded)).toHaveLength(2)

	const before = calls.length
	await seller.hosting.deployAll()
	expect(calls.slice(before).some((c) => c.url.includes("/workers/assets/upload"))).toBe(false)
	expect(calls.slice(before).find((c) => c.method === "PUT")!.body).toBeInstanceOf(FormData)

	failUpload = true
	uploaded = {}
	seller.drafts.save(id, {
		version: "1.1.0",
		files: [{ sha256: hash, url: "https://manage.booth.pm/items/10/downloadables/1" }],
	})
	await seller.drafts.checkAll()
	const result = await seller.publisher.export()
	expect(result.hosted).toMatchObject({ ok: false, message: expect.stringContaining("HTTP 500") })
	expect(seller.overview().items[0]!.variants[0]!.state).toBe("exported")

	await seller.hosting.configure({ accountId: ACCOUNT, subdomain: "shop", worker: "other", replaceUrl: true })
	expect(
		await seller.hosting.configure({
			accountId: ACCOUNT,
			subdomain: "shop",
			worker: "shop-index",
			replaceUrl: true,
		}),
	).toBe("https://shop-index.shop.workers.dev/")
})

it("同名の Worker と、公開済みの URL の変更は確認する", async () => {
	await connect()
	scripts = ["taken"]
	await expect(seller.hosting.configure({ accountId: ACCOUNT, subdomain: "shop", worker: "taken" })).rejects.toThrow(
		"同じ名前",
	)
	await seller.profile.save({ ...seller.profile.require(), url: "https://taken.shop.workers.dev/" })
	expect(await seller.hosting.configure({ accountId: ACCOUNT, subdomain: "shop", worker: "taken" })).toBe(
		"https://taken.shop.workers.dev/",
	)
	await expect(
		seller.hosting.configure({ accountId: ACCOUNT, subdomain: "shop", worker: "Bad_Name" }),
	).rejects.toThrow("Worker の名前")
})

it("解除でトークンを取り消して削除する", async () => {
	await connect()
	await seller.hosting.disconnect()
	expect(calls.some((c) => c.url.endsWith("/oauth2/revoke"))).toBe(true)
	expect(seller.overview().hosting).toBeNull()
})

it("期限切れのトークンは同時に呼ばれても1回だけ更新する", async () => {
	await connect()
	vi.useFakeTimers({ toFake: ["Date"] })
	vi.setSystemTime(Date.now() + 2 * 3600_000)
	await Promise.all([seller.hosting.accounts(), seller.hosting.accounts()])
	vi.useRealTimers()
	const refreshes = calls.filter(
		(c) => c.url.endsWith("/oauth2/token") && (c.body as URLSearchParams).get("grant_type") === "refresh_token",
	)
	expect(refreshes).toHaveLength(1)
})

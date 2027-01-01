import { spawn, type ChildProcess, type StdioOptions } from "node:child_process"
import { existsSync, mkdirSync, readdirSync, rmSync, writeFileSync } from "node:fs"
import { request } from "node:http"
import { join } from "node:path"
import { EXTENSION_IDS } from "@avatance/shared"
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest"
import { readCard } from "../server/lib/card"
import { createKey } from "../server/lib/signing"
import { tempDir, unityPackage, zip } from "./fixtures"

const ROOT = join(import.meta.dirname, "..")
const PORT = 47699
const ORIGIN = `http://127.0.0.1:${PORT}`
const EXT = `chrome-extension://${EXTENSION_IDS[0]}`
const BIN = process.env.AVATANCE_SERVER_BIN
const launch = (env: Record<string, string>, stdio: StdioOptions) =>
	spawn(BIN ?? process.execPath, BIN ? [] : [join(ROOT, "scripts/start.mjs")], {
		env: { ...process.env, AVATANCE_LICENSES: join(ROOT, ".output/licenses.json"), AVATANCE_NO_OPEN: "1", ...env },
		stdio,
	})

interface Reply {
	status: number
	headers: Record<string, any>
	data: Buffer
	json: any
}
function call(
	method: string,
	path: string,
	{ body, headers = {} }: { body?: unknown; headers?: Record<string, string> } = {},
): Promise<Reply> {
	return new Promise((resolve, reject) => {
		const raw = Buffer.isBuffer(body)
		const req = request(
			ORIGIN + path,
			{ method, headers: { ...(body && !raw ? { "content-type": "application/json" } : {}), ...headers } },
			(res) => {
				const chunks: Buffer[] = []
				res.on("data", (c) => chunks.push(c))
				res.on("end", () => {
					const data = Buffer.concat(chunks)
					let json: any = null
					try {
						json = JSON.parse(data.toString())
					} catch {}
					resolve({ status: res.statusCode!, headers: res.headers, data, json })
				})
			},
		)
		req.on("error", reject)
		req.end(body === undefined ? undefined : raw ? body : JSON.stringify(body))
	})
}

describe.skipIf(!existsSync(join(ROOT, ".output/server/index.mjs")))("サーバー", () => {
	let server: ChildProcess
	let dir: string
	let cookie: Record<string, string>

	beforeAll(async () => {
		dir = tempDir()
		server = launch(
			{
				NITRO_PORT: String(PORT),
				AVATANCE_DATA_DIR: join(dir, "data"),
				AVATANCE_ALCOM_DIR: join(dir, "alcom"),
				AVATANCE_UI_TOKEN: "ui-token",
				AVATANCE_DOWNLOADS_DIR: join(dir, "downloads"),
			},
			"ignore",
		)
		for (let i = 0; i < 100; i++) {
			const reply = await call("GET", "/auth?token=ui-token").catch(() => null)
			if (reply) {
				cookie = { cookie: reply.headers["set-cookie"][0].split(";")[0] }
				return
			}
			await new Promise((resolve) => setTimeout(resolve, 100))
		}
		throw new Error("起動しません")
	}, 20_000)
	afterAll(async () => {
		const closed = new Promise((resolve) => server.once("exit", resolve))
		server.kill()
		await closed
		rmSync(dir, { recursive: true, force: true })
	})
	const api = async (method: string, path: string, body?: unknown) => {
		const reply = await call(method, `/api${path}`, { body, headers: cookie })
		expect(reply.status, reply.data.toString()).toBe(200)
		return reply.json
	}

	it("許可していない呼び出しを断る", async () => {
		expect((await call("GET", "/api/state")).status).toBe(401)
		expect((await call("GET", "/auth?token=bad")).status).toBe(403)
		expect((await call("GET", "/api/state", { headers: { ...cookie, host: "evil.example" } })).status).toBe(403)
		expect(
			(await call("GET", "/api/state", { headers: { ...cookie, "sec-fetch-site": "cross-site" } })).status,
		).toBe(403)
		expect(
			(await call("POST", "/api/pair", { headers: { ...cookie, origin: "https://evil.example" } })).status,
		).toBe(403)
		expect((await call("GET", "/vpm/index.json", { headers: cookie })).status).toBe(401)
		expect(
			(await call("POST", "/ext/ping", { headers: { origin: `chrome-extension://${"a".repeat(32)}` } })).status,
		).toBe(403)
		expect((await call("POST", "/ext/ping", { headers: { ...cookie, origin: EXT } })).status).toBe(401)
		expect((await call("GET", "/api/none", { headers: cookie })).status).toBe(404)
	})

	it("表記の異なるパスを断る", async () => {
		for (const path of [
			"/%61pi/pair",
			"/api/../ext/pair",
			"/api/%2e%2e/ext/pair",
			"//x/api/pair",
			"/api/a\\..\\pair",
			"/%76pm/index.json",
		]) {
			const status = await new Promise((resolve, reject) => {
				request(
					{
						host: "127.0.0.1",
						port: PORT,
						method: "POST",
						path,
						headers: { ...cookie, origin: "https://evil.example" },
					},
					(res) => resolve(res.resume().statusCode),
				)
					.on("error", reject)
					.end()
			})
			expect([path, status]).toEqual([path, 400])
		}
		expect((await call("POST", "/", { headers: { ...cookie, "sec-fetch-site": "cross-site" } })).status).toBe(403)
	})
	it("使用中のポートでは起動せず、待ち受けの開始を知らせる", async () => {
		const run = (port: number) => {
			const child = launch(
				{
					NITRO_PORT: String(port),
					AVATANCE_DATA_DIR: join(dir, "other"),
					AVATANCE_ALCOM_DIR: join(dir, "alcom"),
					AVATANCE_PARENT: "1",
				},
				["pipe", "pipe", "ignore"],
			)
			let text = ""
			child.stdout.on("data", (data) => (text += data))
			return {
				child,
				text: () => text,
				exited: new Promise<number | null>((resolve) => child.once("exit", resolve)),
			}
		}
		const blocked = run(PORT)
		expect(await blocked.exited).toBe(98)
		expect(blocked.text()).not.toContain("ready")
		const free = run(PORT - 4)
		await expect.poll(free.text, { timeout: 10_000 }).toMatch(/^ready$/m)
		free.child.stdin.end()
		await free.exited
	}, 20_000)
	it("入れ子の深い package.json を取り込んでも表示できる", async () => {
		const data = await zip({
			"package.json": `{"name":"com.shop.deep","version":"1.0.0","x":${"[".repeat(6000)}${"]".repeat(6000)}}`,
		})
		const file = (await call("POST", "/api/files?name=deep.zip", { body: data, headers: cookie })).json
		expect((await call("GET", "/api/state", { headers: cookie })).status).toBe(200)
		expect((await call("DELETE", `/api/files/${file.hash}`, { headers: cookie })).status).toBe(200)
	})
	it("取り込みから ALCOM への受け渡しまで通る", async () => {
		const data = await zip({
			"a.unitypackage": await unityPackage({ "Assets/a.png": "a" }),
			"readme.txt": Buffer.from([0x83, 0x65, 0x83, 0x58, 0x83, 0x67]),
		})
		const file = (
			await call("POST", `/api/files?name=${encodeURIComponent("衣装_v1.2.zip")}`, {
				body: data,
				headers: cookie,
			})
		).json
		const state = await api("GET", "/state")
		expect(state.inbox[0].suggestion).toMatchObject({ version: "1.2.0" })
		expect((await api("GET", `/files/${file.hash}/doc?path=readme.txt`)).text).toBe("テスト")
		expect(await api("GET", `/files/${file.hash}/tree`)).toEqual([
			{ path: "a.unitypackage", size: expect.any(Number) },
			{ path: "readme.txt", size: 6 },
		])
		expect(await api("GET", `/files/${file.hash}/tree?package=a.unitypackage`)).toEqual([
			{ path: "Assets/a.png", size: null },
		])
		expect((await call("GET", `/api/files/${file.hash}/tree?package=x`, { headers: cookie })).status).toBe(404)

		const raw = await call("GET", `/api/files/${file.hash}/raw?path=readme.txt`, { headers: cookie })
		expect([raw.status, raw.data.length]).toEqual([200, 6])
		expect(
			(await call("GET", `/api/files/${file.hash}/raw?path=readme.txt&view=1`, { headers: cookie })).status,
		).toBe(400)
		expect((await call("GET", `/api/files/${file.hash}/raw?path=..%2Fx`, { headers: cookie })).status).toBe(404)
		for (const [path, action] of [
			["readme.txt", "open"],
			["readme.txt", "reveal"],
			["", "reveal"],
			["", "expand"],
		])
			await api("POST", `/files/${file.hash}/open`, { path, action })
		const copied = readdirSync(join(dir, "data/tmp"), { recursive: true, encoding: "utf8" }).map((name) =>
			name.replaceAll("\\", "/").split("/").slice(1).join("/"),
		)
		expect(copied).toEqual(
			expect.arrayContaining(["readme.txt", "衣装_v1.2.zip", "衣装_v1.2/a.unitypackage", "衣装_v1.2/readme.txt"]),
		)
		expect(
			(
				await call("POST", `/api/files/${file.hash}/open`, {
					body: { path: "a.unitypackage", action: "open" },
					headers: cookie,
				})
			).status,
		).toBe(400)

		const { id } = await api("POST", "/releases", {
			product: { name: "衣装" },
			label: "1.2",
			version: "1.2.0",
			files: [{ hash: file.hash, kind: "unity" }],
		})
		await api("POST", `/releases/${id}/finalize`, {})
		const product = (await api("GET", "/state")).products[0]
		await api("PATCH", `/products/${product.id}`, { published: true })

		const { DatabaseSync } = await import("node:sqlite")
		const db = new DatabaseSync(join(dir, "data/library.sqlite"), { readOnly: true })
		const row = db.prepare("SELECT value FROM settings WHERE key = 'vpmToken'").get() as
			| { value: string }
			| undefined
		db.close()
		const headers = { authorization: `Bearer ${row!.value}` }
		const listing = (await call("GET", "/vpm/index.json", { headers })).json
		const version = (Object.values(listing.packages)[0] as any).versions["1.2.0"]
		expect(version.url.startsWith(ORIGIN)).toBe(true)
		const pack = await call("GET", new URL(version.url).pathname, { headers })
		expect([pack.status, pack.headers["content-type"], pack.data.subarray(0, 2).toString()]).toEqual([
			200,
			"application/zip",
			"PK",
		])
		expect((await call("GET", "/vpm/com.example.none/1.0.0.zip", { headers })).status).toBe(404)

		await api("PATCH", `/products/${product.id}`, { shop: "ショップA" })
		const names = async (path = "/vpm/index.json") =>
			Object.values((await call("GET", path, { headers })).json.packages).map(
				(p: any) => p.versions["1.2.0"].displayName,
			)
		expect(await names()).toEqual(["ショップA | 衣装"])
		await api("POST", "/alcom/shops", { shop: "ショップA", enabled: true })
		const { id: shop } = (await api("GET", "/alcom")).shops[0]
		const path = `/vpm/shops/${shop}/index.json`
		expect((await call("GET", path, { headers: cookie })).status).toBe(401)
		expect((await call("GET", "/vpm/shops/0123456789abcdef/index.json", { headers })).status).toBe(404)
		expect((await call("GET", path, { headers })).json).toMatchObject({
			name: "ショップA",
			id: `avatance.shop.${shop}`,
			url: ORIGIN + path,
		})
		expect(await names()).toHaveLength(1)
		expect(await names(path)).toEqual(["ショップA | 衣装"])
		expect(await names()).toEqual([])
		expect((await api("GET", "/alcom")).packages).toMatchObject([
			{ source: "ショップA", pending: false, version: "1.2.0" },
		])
		await api("POST", "/alcom/shops", { shop: "ショップA", enabled: false })
		expect([await names(), await names(path)]).toEqual([["ショップA | 衣装"], []])
	})

	it("更新の確認を一括で記録する", async () => {
		const ids: string[] = []
		for (let i = 0; i < 11; i++)
			ids.push(
				(await api("POST", "/products", { name: `確認${i}`, url: i ? `https://example.com/${i}` : "" })).id,
			)
		const post = async (ids: string[], open: boolean) =>
			(await call("POST", "/api/products/check", { body: { ids, open }, headers: cookie })).status
		const checked = async () =>
			(await api("GET", "/state")).products.filter((p: any) => ids.includes(p.id) && p.checkedAt).length
		expect(await post(ids, true)).toBe(400)
		expect(await post(ids.slice(0, 2), true)).toBe(400)
		expect(await checked()).toBe(0)
		expect(await post(ids.slice(1), true)).toBe(200)
		expect(await checked()).toBe(10)
		expect(await post(ids, false)).toBe(200)
		expect(await checked()).toBe(11)
	})

	it("拡張とつなぎ、ダウンロードを受け取る", async () => {
		const base = { origin: EXT, "x-avatance-protocol": "1" }
		const { code } = await api("POST", "/pair")
		const wrong = code === "000000" ? "000001" : "000000"
		expect((await call("POST", "/ext/pair", { body: { code: wrong }, headers: base })).status).toBe(403)
		const { token } = (await call("POST", "/ext/pair", { body: { code }, headers: base })).json
		const headers = { ...base, authorization: `Bearer ${token}` }
		expect((await call("POST", "/ext/ping", { headers })).status).toBe(200)
		expect((await call("POST", "/ext/ping", { headers: { ...headers, "x-avatance-protocol": "0" } })).status).toBe(
			426,
		)

		mkdirSync(join(dir, "downloads"))
		const outside = join(dir, "outside.zip")
		writeFileSync(outside, await zip({ "o.unitypackage": await unityPackage({ "Assets/o.mat": "o" }) }))
		expect((await call("POST", "/ext/download", { body: { fileId: "4", path: outside }, headers })).status).toBe(
			200,
		)
		expect(existsSync(outside)).toBe(true)
		const path = join(dir, "downloads", "material.zip")
		writeFileSync(path, await zip({ "m.unitypackage": await unityPackage({ "Assets/m.mat": "m" }) }))
		const product = { itemId: "10", name: "素材", shop: "店" }
		const received = await call("POST", "/ext/download", { body: { fileId: "5", path, product }, headers })
		expect(received.status).toBe(200)
		expect(received.json).toMatchObject({ state: "inbox", file: { name: "material.zip" } })
		expect(existsSync(path)).toBe(false)
		const hash = received.json.file.hash
		const reveal = (hashes: string[], release = false) =>
			call("POST", "/ext/reveal", { body: { hashes, release }, headers })
		expect((await reveal(["f".repeat(64)])).status).toBe(404)
		expect((await reveal([hash, "f".repeat(64)], true)).json.hashes).toEqual([hash])
		expect((await api("GET", "/pulse")).reveal).toEqual({ hashes: [hash], release: true })
		expect((await call("POST", "/ext/items", { body: { itemIds: ["10", "11", "10"] }, headers })).json).toEqual({
			items: { 10: { state: "unsorted" } },
		})
		expect((await api("GET", "/pulse")).reveal).toBeNull()
		const open = (itemId: string) => call("POST", "/ext/reveal", { body: { itemId }, headers })
		expect((await open("99")).status).toBe(404)
		expect((await open("10")).status).toBe(200)
		expect((await api("GET", "/pulse")).reveal).toEqual({ hashes: [hash], release: false })
		await api("POST", "/settings", { moveDownloads: false })
		const kept = join(dir, "downloads", "kept.zip")
		writeFileSync(kept, await zip({ "k.unitypackage": await unityPackage({ "Assets/k.mat": "k" }) }))
		expect(
			(
				await call("POST", "/ext/download", {
					body: { fileId: "8", path: kept, product: { ...product, itemId: "11" } },
					headers,
				})
			).status,
		).toBe(200)
		expect(existsSync(kept)).toBe(true)
		const carded = join(dir, "downloads", "衣装.avatance.zip")
		const card = {
			type: "avatance",
			schemaVersion: 1,
			packageId: "com.example.carded",
			name: "衣装",
			author: "",
			indexUrl: "https://example.invalid/index.json",
			publicKey: createKey().publicKey,
		}
		writeFileSync(carded, await zip({ "衣装.avatance": JSON.stringify(card) }))
		expect(
			(await call("POST", "/ext/download", { body: { fileId: "9", path: carded, product }, headers })).status,
		).toBe(200)
		expect((await api("GET", "/state")).offers).toMatchObject([
			{ packageId: "com.example.carded", item: { name: "素材" } },
		])
		await api("DELETE", "/offers/com.example.carded")
		expect(
			(await call("POST", "/ext/download", { body: { fileId: "6", path: "\\\\server\\share\\a.zip" }, headers }))
				.status,
		).toBe(400)
		expect(
			(await call("POST", "/ext/download", { body: { fileId: "6", path: join(dir, "none.zip") }, headers }))
				.status,
		).toBe(404)
		const library = {
			products: [
				{
					...product,
					files: [
						{ fileId: "5", name: "material.zip" },
						{ fileId: "7", name: "b.zip" },
					],
				},
			],
		}
		expect((await call("POST", "/ext/library", { body: library, headers })).json.files).toMatchObject({
			5: "owned",
			7: "new",
		})
		const state = await api("GET", "/state")
		expect(state.inbox.map((f: any) => f.name)).toEqual(["kept.zip", "material.zip", "outside.zip"])
		expect(state.products.find((p: any) => p.name === "素材")).toBeUndefined()
		expect(state.inbox.find((f: any) => f.name === "material.zip").suggestion).toMatchObject({
			name: "素材",
			booth: { itemId: product.itemId },
		})
	})

	it("控えの状態に戻し、続けて使える", { timeout: 25_000 }, async () => {
		const before = await api("GET", "/state")
		const backup = await vi.waitFor(
			async () => {
				const [first] = await api("GET", "/backups")
				expect(first).toMatchObject({ kind: "daily" })
				return first
			},
			{ timeout: 15_000, interval: 200 },
		)
		expect(await api("POST", "/backups/restore", { name: backup.name })).toEqual({ missing: 0 })
		const after = await api("GET", "/state")
		expect(after.revisions.library).toBeGreaterThan(before.revisions.library)
		const saved = (await api("GET", "/backups")).find((b: any) => b.kind === "restore")
		await api("POST", "/backups/restore", { name: saved.name })
		expect((await api("GET", "/state")).products.length).toBe(before.products.length)
		expect((await call("POST", "/api/backups/restore", { body: { name: "../x" }, headers: cookie })).status).toBe(
			404,
		)
	})
	it("動きを追加して読み出し、不正な記録を断る", async () => {
		const recording = {
			roles: ["hips"],
			limbs: {},
			length: 1,
			frames: 2,
			data: Buffer.alloc(28, 1).toString("base64"),
		}
		const ui = (method: string, path: string, body?: unknown) =>
			call(method, `/api/motions${path}`, { body, headers: cookie })
		const send = (change: object) =>
			ui("POST", "", { motions: [{ name: " 手を振る ", still: false, recording: { ...recording, ...change } }] })
		expect((await send({ frames: 3 })).status).toBe(400)
		expect((await send({ roles: ["../x"] })).status).toBe(400)
		const [id] = (await send({})).json.ids
		expect((await ui("GET", `/${id}`)).json).toEqual(recording)
		await ui("POST", "/layout", { order: [id, "walk"], hide: "idle" })
		const { motions, settings } = await api("GET", "/state")
		expect(motions).toEqual([{ id, name: "手を振る", still: false }])
		expect(settings.motions).toEqual({ order: [id, "walk"], hidden: ["idle"] })
		expect((await ui("DELETE", `/${id}`)).status).toBe(200)
		expect((await ui("GET", `/${id}`)).status).toBe(404)
	})
	it("保存先を移しても内容が残る", async () => {
		const before = await api("GET", "/state")
		const backups = await api("GET", "/backups")
		expect(
			(await call("POST", "/api/data-dir", { body: { path: join(dir, "data", "inner") }, headers: cookie }))
				.status,
		).toBe(400)
		await api("POST", "/data-dir", { path: join(dir, "moved") })
		expect((await api("GET", "/data-dir")).path).toBe(join(dir, "moved"))
		expect((await api("GET", "/state")).products.length).toBe(before.products.length)
		expect(await api("GET", "/backups")).toEqual(backups)
	})
	it("鍵の発行から書き出しと .avatance の受信まで通る", async () => {
		const output = join(dir, "shop")
		mkdirSync(output)
		expect((await api("GET", "/state")).settings.seller).toBe(false)
		await api("POST", "/seller", {
			name: "ショップ",
			author: "作者",
			prefix: "com.example",
			url: "https://example.invalid/shop",
			output,
		})
		expect((await api("GET", "/state")).settings.seller).toBe(true)
		const key = await api("POST", "/seller/keys", { name: "ショップ鍵" })
		const backup = await api("POST", `/seller/keys/${key.id}/backup`, { passphrase: "十二文字以上の合言葉です。" })
		expect(
			await api("POST", "/seller/keys/import", { text: backup.text, passphrase: "十二文字以上の合言葉です。" }),
		).toEqual(key)
		const item = await api("POST", "/seller/items", { name: "Outfit" })
		const variant = await api("POST", `/seller/items/${item.id}/variants`, { name: "standard" })
		const data = await zip({ "a.unitypackage": await unityPackage({ "Assets/shop.png": "shop" }) })
		const file = (await call("POST", "/api/files?name=outfit.zip", { body: data, headers: cookie })).json
		await api("POST", `/seller/variants/${variant.id}/versions`, {
			version: "1.0.0",
			files: [{ sha256: file.hash, url: "https://manage.booth.pm/items/10/downloadables/1" }],
		})
		await expect.poll(async () => (await api("GET", "/seller")).pending, { timeout: 10_000 }).toBe(1)
		const overview = JSON.stringify(await api("GET", "/seller"))
		expect(overview).not.toContain("secret")
		expect((await api("POST", "/seller/export", {})).variants).toMatchObject([{ change: "first" }])
		expect(existsSync(join(output, "outfit/standard/index.json"))).toBe(true)
		const archive = await call("POST", "/api/seller/archive", { body: {}, headers: cookie })
		expect(archive.headers["content-type"]).toBe("application/zip")

		const card = await api("POST", `/seller/variants/${variant.id}/card`)
		const archived = Buffer.from(card.data, "base64")
		const offer = (name: string, body: Buffer) =>
			call("POST", `/api/offers?name=${encodeURIComponent(name)}`, { body, headers: cookie })
		expect((await offer(card.name, archived)).json).toMatchObject({
			packageId: "com.example.outfit.standard",
			registered: false,
		})
		expect((await offer("outfit.zip", data)).json ?? null).toBeNull()
		expect((await offer("a.avatance", Buffer.alloc(65 * 1024))).status).toBe(413)
		const path = join(dir, "a.avatance")
		writeFileSync(path, (await readCard(card.name, archived))!)
		expect(await api("POST", "/offers/open", { path })).toMatchObject({
			packageId: "com.example.outfit.standard",
			registered: false,
		})
		expect((await api("GET", "/state")).offers).toMatchObject([
			{ host: "example.invalid", item: null, before: null },
		])
		expect(
			(await call("POST", "/api/offers/com.example.outfit.standard/accept", { headers: cookie })).status,
		).toBeGreaterThanOrEqual(400)
		expect(
			(await call("POST", "/api/offers/open", { body: { path: join(output, "index.html") }, headers: cookie }))
				.status,
		).toBe(404)
		await api("DELETE", "/offers/com.example.outfit.standard")
		expect((await api("GET", "/state")).offers).toEqual([])
	}, 60_000)
})

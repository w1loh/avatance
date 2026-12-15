import type { IndexPayload } from "@avatance/shared"
import { expect, it } from "vitest"
import { createKey, fingerprint, lockKey, open, parseCard, publicOf, seal, unlockKey } from "../server/lib/signing"

const key = createKey()
const payload: IndexPayload = {
	type: "avatance-index",
	schemaVersion: 1,
	packageId: "com.example.outfit",
	indexUrl: "https://shop.example/a/index.json",
	sequence: 5,
	issuedAt: "2026-01-01T00:00:00.000Z",
	name: "衣装",
	author: "作者",
	versions: [
		{
			version: "1.0.0",
			description: "",
			unity: "2022.3",
			dependencies: {},
			files: [{ url: "https://booth.pm/downloadables/1", filename: "a.zip", sha256: "a".repeat(64) }],
		},
	],
}
const card = {
	type: "avatance",
	schemaVersion: 1,
	packageId: "com.example.outfit",
	name: "衣装",
	author: "作者",
	indexUrl: payload.indexUrl,
	publicKey: key.publicKey,
}

it("署名した内容だけを読み取る", () => {
	const text = seal(payload, key.secret)
	expect(open(text, key.publicKey)).toEqual(payload)
	const envelope = JSON.parse(text)
	expect(() =>
		open(JSON.stringify({ ...envelope, payload: envelope.payload.replace("1.0.0", "9.0.0") }), key.publicKey),
	).toThrow("署名")
	expect(() => open(text, createKey().publicKey)).toThrow("署名")
	expect(() => open(JSON.stringify({ ...envelope, signature: "AAAA" }), key.publicKey)).toThrow("署名")
	expect(() => open(envelope.payload, key.publicKey)).toThrow("署名付き")
})

it("申告されたアルゴリズムを使用しない", () => {
	const envelope = JSON.parse(seal(payload, key.secret))
	expect(open(JSON.stringify({ ...envelope, alg: "none" }), key.publicKey).sequence).toBe(5)
	expect(() => open(JSON.stringify({ ...envelope, alg: "none", signature: "AAAA" }), key.publicKey)).toThrow("署名")
})

it("不正な .avatance を拒否する", () => {
	expect(parseCard(`\uFEFF${JSON.stringify(card)}`)).toMatchObject({ packageId: "com.example.outfit" })
	for (const change of [
		{ type: "x" },
		{ packageId: "Bad" },
		{ indexUrl: "http://shop.example/" },
		{ indexUrl: "https://a:b@shop.example/" },
		{ publicKey: "ml-dsa-65:AAAA" },
		{ publicKey: key.publicKey.replace("ml-dsa-65", "ed25519") },
		{ name: "\u202e" },
	])
		expect(() => parseCard(JSON.stringify({ ...card, ...change })), JSON.stringify(change)).toThrow()
	expect(() => parseCard(JSON.stringify({ ...card, schemaVersion: 2 }))).toThrow("新しいバージョン")
	expect(() => parseCard("broken")).toThrow("形式")
})

it("BOOTH 以外の URL を含む内容を拒否する", () => {
	const bad = {
		...payload,
		versions: [
			{
				...payload.versions[0]!,
				files: [{ url: "https://evil.example/downloadables/1", filename: "a", sha256: "a".repeat(64) }],
			},
		],
	}
	expect(() => seal(bad, key.secret)).toThrow()
})

it("鍵のバックアップを復元する", async () => {
	expect(publicOf(key.secret)).toBe(key.publicKey)
	expect(fingerprint(key.publicKey)).toMatch(/^([0-9a-f]{4} ){7}[0-9a-f]{4}$/)
	const text = await lockKey("ショップ鍵", key, "合言葉 test")
	expect(text).not.toContain(key.secret.toString("base64"))
	expect(await unlockKey(text, "合言葉 test")).toEqual({ name: "ショップ鍵", ...key })
	await expect(unlockKey(text, "wrong")).rejects.toThrow("一致しない")
	await expect(unlockKey(text.replace(/"N": \d+/, '"N": 2'), "合言葉 test")).rejects.toThrow("形式")
})

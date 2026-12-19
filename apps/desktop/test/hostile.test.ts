import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs"
import { join } from "node:path"
import { DatabaseSync } from "node:sqlite"
import { gzipSync } from "node:zlib"
import { afterEach, beforeEach, describe, expect, it } from "vitest"
import { confirmConflict, nameConflicts, takeConflicts } from "../server/lib/conflicts"
import { openDatabase } from "../server/lib/db"
import { UserError } from "../server/lib/errors"
import { Indexes } from "../server/lib/indexes"
import { VpmManifest } from "../server/lib/inspect"
import { Library } from "../server/lib/library"
import { repositoryNames } from "../server/lib/repository-names"
import { checkScripts, stripComments } from "../server/lib/scripts"
import { createKey, seal } from "../server/lib/signing"
import { markDownloaded } from "../server/lib/store"
import { listPathnames, newBudget } from "../server/lib/unitypackage"
import { legacyDatabase } from "./fixtures"
import { guidOf, stream, tempDir, unityPackage, zip } from "./fixtures"

let lib: Library
let indexes: Indexes
let remote: string
beforeEach(() => {
	lib = new Library(tempDir())
	indexes = new Indexes(lib, async () => remote)
})
afterEach(() => {
	lib.close()
	rmSync(lib.dataDir, { recursive: true, force: true })
})

const key = createKey()
async function subscribe(packageId: string, ...versions: string[]) {
	const url = `https://shop.example/${packageId}/index.json`
	remote = seal(
		{
			type: "avatance-index",
			schemaVersion: 1,
			packageId,
			indexUrl: url,
			sequence: 1,
			issuedAt: "2026-01-01T00:00:00.000Z",
			name: packageId,
			author: "shop",
			versions: versions.map((version) => ({
				version,
				description: "",
				unity: "2022.3",
				dependencies: {},
				files: [{ url: "https://booth.pm/downloadables/1", filename: "a.zip", sha256: "a".repeat(64) }],
			})),
		},
		key.secret,
	)
	const product = () => {
		const id = lib.products.create({ name: packageId, kind: "indexed" })
		lib.run("UPDATE products SET published = 1 WHERE id = ?", id)
		return id
	}
	await indexes.subscribe({ packageId, url, publicKey: key.publicKey }, product)
}
const alcom = (
	packages: Record<string, string[]>,
	{ own = [] as string[], registered = true, claimed = "https://tool.example/" } = {},
) => {
	const dir = join(lib.dataDir, "alcom")
	const file = (name: string) => join(dir, "Repos", name)
	mkdirSync(join(dir, "Repos"), { recursive: true })
	const entries = Object.entries(packages).map(([name, versions]) => [
		name,
		{ versions: Object.fromEntries(versions.map((v) => [v, { name, version: v }])) },
	])
	writeFileSync(
		file("tool.json"),
		JSON.stringify({ repo: { name: "ツール", url: claimed, packages: Object.fromEntries(entries) } }),
	)
	writeFileSync(
		file("own.json"),
		JSON.stringify({
			repo: {
				name: "Avatance",
				url: "http://127.0.0.1:47610/vpm/index.json",
				packages: Object.fromEntries(own.map((name) => [name, {}])),
			},
		}),
	)
	writeFileSync(file("broken.json"), "{")
	writeFileSync(
		join(dir, "settings.json"),
		JSON.stringify({
			userRepos: [
				...(registered ? [{ localPath: file("tool.json"), url: "https://tool.example/" }] : []),
				{ localPath: file("own.json"), url: "http://127.0.0.1:47610/vpm/index.json" },
				{ localPath: file("broken.json") },
				{ localPath: 1 },
				null,
			],
		}),
	)
	lib.holdersOf = repositoryNames(dir)
}

describe("同名のパッケージ", () => {
	it("登録を解除したリポジトリの記録は対象にしない", async () => {
		alcom({ "com.shop.outfit": ["1.0.0"] }, { registered: false })
		await subscribe("com.shop.outfit", "1.0.0")
		expect(nameConflicts(lib)).toEqual([])
	})
	it("リポジトリが申告する URL を信用しない", async () => {
		await subscribe("com.shop.outfit", "1.0.0")
		for (const claimed of ["http://127.0.0.1:47610/vpm/index.json", "https://shop.example/"]) {
			alcom({ "com.shop.outfit": ["99.0.0"] }, { claimed })
			expect(nameConflicts(lib).map((c) => c.repository.key)).toEqual(["https://tool.example/"])
		}
	})
	it("使用中のパッケージと同名のものが、後から現れた場合に警告する", async () => {
		await subscribe("com.shop.outfit", "1.0.0", "1.2.0")
		const { hash } = await lib.files.importStream(
			stream(await zip({ "package.json": '{"name":"com.shop.ribbon","version":"2.0.0"}' })),
			"a.zip",
		)
		await lib.releases.finalize(
			lib.releases.saveDraft({ product: { name: "リボン" }, version: "2.0.0", files: [{ hash, kind: "unity" }] }),
		)
		expect(takeConflicts(lib)).toEqual([])

		alcom({
			"com.shop.outfit": ["99.0.0", "1.0.0", "不正"],
			"com.shop.ribbon": ["2.0.1"],
			"com.other.tool": ["1.0.0"],
		})
		const ribbon = lib.products.list().find((p) => p.name === "リボン")!
		lib.products.patch(ribbon.id, { published: false })
		expect(nameConflicts(lib).map((c) => c.vpmName)).toEqual(["com.shop.outfit"])
		lib.products.patch(ribbon.id, { published: true })

		const repository = { key: "https://tool.example/", name: "ツール" }
		const found = takeConflicts(lib)
		expect(found).toHaveLength(2)
		expect(found).toContainEqual(
			expect.objectContaining({
				vpmName: "com.shop.outfit",
				version: "1.2.0",
				repository: { ...repository, version: "99.0.0" },
				confirmed: false,
			}),
		)
		expect(found).toContainEqual(
			expect.objectContaining({
				vpmName: "com.shop.ribbon",
				productId: ribbon.id,
				version: "2.0.0",
				repository: { ...repository, version: "2.0.1" },
			}),
		)
		expect(takeConflicts(lib)).toEqual([])

		confirmConflict(lib, "com.shop.outfit", repository.key)
		expect(
			nameConflicts(lib)
				.filter((c) => !c.confirmed)
				.map((c) => c.vpmName),
		).toEqual(["com.shop.ribbon"])
		alcom({})
		expect(takeConflicts(lib)).toEqual([])
		alcom({ "com.shop.outfit": ["99.0.0"], "com.shop.ribbon": ["2.0.1"] })
		expect(takeConflicts(lib).map((c) => c.vpmName)).toEqual(["com.shop.ribbon"])
	})
})

describe("取り込むファイルの検査", () => {
	it("入れ子の深い package.json を持ち込まない", async () => {
		const json = `{"name":"com.shop.a","version":"1.0.0","x":${"[".repeat(6000)}${"]".repeat(6000)}}`
		const file = await lib.files.importStream(stream(await zip({ "package.json": json })), "a.zip")
		expect(file.inspection.vpm).toEqual({ name: "com.shop.a", version: "1.0.0" })
	})
	it("保存済みの記録からも取り除く", () => {
		const dir = mkdtempSync(join(lib.dataDir, "old-"))
		const path = join(dir, "library.sqlite")
		const before = legacyDatabase(path, 8)
		const x = `${"[".repeat(6000)}${"]".repeat(6000)}`
		before
			.prepare("INSERT INTO source_files (hash, name, size, inspection, created_at) VALUES (?, ?, 1, ?, ?)")
			.run("a", "a.zip", `{"type":"zip","vpm":{"name":"com.shop.a","version":"1.0.0","x":${x}}}`, "")
		before.close()
		const db: DatabaseSync = openDatabase(path)
		expect(db.prepare("SELECT inspection FROM source_files").get()).toMatchObject({
			inspection: '{"type":"zip","vpm":{"name":"com.shop.a","version":"1.0.0"},"license":null}',
		})
		db.close()
	})
	it("公式の名前を使う VPM 形式の ZIP を連携しない", async () => {
		const { hash } = await lib.files.importStream(
			stream(await zip({ "package.json": '{"name":"com.vrchat.base","version":"99.0.0"}' })),
			"a.zip",
		)
		const id = lib.releases.saveDraft({
			product: { name: "リボン" },
			version: "99.0.0",
			files: [{ hash, kind: "unity" }],
		})
		await expect(lib.releases.finalize(id)).rejects.toThrow("公式パッケージ")
	})
	it("長すぎる配置先と、多すぎる一覧を拒否する", async () => {
		await expect(
			listPathnames(stream(await unityPackage({ [`Assets/${"a".repeat(5000)}`]: "a" }))),
		).rejects.toThrow(UserError)
		const data = await unityPackage({ "Assets/a.png": "a", "Assets/b.png": "b" })
		await expect(listPathnames(stream(data), { ...newBudget(), pathnames: 20 })).rejects.toThrow("大きすぎます")
		await expect(listPathnames(stream(data), { ...newBudget(), entries: 3 })).rejects.toThrow("大きすぎます")
		await expect(
			listPathnames(stream(gzipSync(Buffer.alloc(1e6))), { ...newBudget(), bytes: 1e5 }),
		).rejects.toThrow("大きすぎます")
		expect(await listPathnames(stream(data))).toHaveLength(2)
	})
	it("確認中に終了したファイルを繰り返し確認しない", async () => {
		const data = await unityPackage({ "Assets/a.png": "a" })
		const { hash } = await lib.files.importStream(stream(data), "a.unitypackage")
		await lib.files.delete(hash)
		lib.setSetting(`inspecting:${hash}`, "1")
		expect((await lib.files.importStream(stream(data), "a.unitypackage")).inspection.error).toContain(
			"アプリが終了",
		)
		await lib.files.delete(hash)
		const [a, b] = await Promise.all([1, 2].map(() => lib.files.importStream(stream(data), "a.unitypackage")))
		expect([a!.inspection.error, b!.inspection.error]).toEqual([null, null])
	})
	it("極端なプログラムの検査で停止しない", async () => {
		const file = (name: string, body: string) => {
			const path = join(lib.dataDir, name)
			writeFileSync(path, body)
			return path
		}
		const asmdef = { path: "A/a.asmdef", file: file("a.asmdef", '{"name":"a"}') }
		const start = Date.now()
		for (const [i, body] of ["\n".repeat(4e6), "\r".repeat(4e6), "/* ".repeat(1e6), " ".repeat(4e6)].entries()) {
			await checkScripts([asmdef, { path: "A/a.cs", file: file(`${i}.cs`, body) }])
		}
		expect(Date.now() - start).toBeLessThan(5000)
		const many = Array.from({ length: 300 }, (_, i) => ({ path: `d${i}/a.png`, file: asmdef.file }))
		await expect(checkScripts([asmdef, { path: "A/a.cs", file: file("x.cs", "") }, ...many])).rejects.toThrow(
			"検査可能な数",
		)
	})
	it("コメントだけを取り除く", () => {
		expect(stripComments("a/* b */c\n  // d\ne /* f")).toBe("ac\n\ne /* f")
		expect(stripComments("/*/ a */b")).toBe("b")
	})
	it.skipIf(process.platform !== "win32")("取り出したファイルに、取得元の印を付ける", async () => {
		const path = join(lib.dataDir, "a.txt")
		writeFileSync(path, guidOf("a"))
		await markDownloaded(path)
		expect(readFileSync(`${path}:Zone.Identifier`, "utf8")).toContain("ZoneId=3")
	})
})

it("manifest の必須項目は従来どおり検査する", () => {
	expect(VpmManifest.safeParse({ name: "A", version: "1.0.0" }).success).toBe(false)
	expect(VpmManifest.safeParse({ name: "com.a.b", version: "1" }).success).toBe(false)
})

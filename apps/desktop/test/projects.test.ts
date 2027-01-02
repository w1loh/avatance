import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, symlinkSync, writeFileSync } from "node:fs"
import { dirname, join, relative } from "node:path"
import { DatabaseSync } from "node:sqlite"
import { afterEach, beforeEach, expect, it } from "vitest"
import { buildFingerprint, byContent, byGuid, Filter } from "../server/lib/fingerprint"
import { sha256 } from "../server/lib/hash"
import { Indexes } from "../server/lib/indexes"
import { Library } from "../server/lib/library"
import { migrate } from "../server/lib/migration"
import { place } from "../server/lib/placement"
import { projectId, Projects } from "../server/lib/projects"
import { credits } from "../server/lib/projects/credits"
import { type Asset, judge } from "../server/lib/projects/judge"
import { createKey, seal } from "../server/lib/signing"
import { findEditors } from "../server/lib/unity-editors"
import type { InstallPlan, UnityProject } from "../shared/types"
import { dataUrl, guidOf, stream, tempDir, unityPackage, webp, zip } from "./fixtures"

const asset = (name: string, body: string, entry = ""): Asset => ({ guid: name, entry, size: 1, sha256: body })
const found = (name: string, body: string) => ({ guid: name, path: `X/${name}`, size: 1, sha256: body })

it("内容の一致が最も多いバージョンを選ぶ", () => {
	const candidates = [
		{
			releaseId: "r1",
			packageId: "p",
			productId: "p",
			assets: [asset("a.png", "1"), asset("b.fbx", "1"), asset("c.mat", "1")],
		},
		{
			releaseId: "r2",
			packageId: "p",
			productId: "p",
			assets: [asset("a.png", "2"), asset("b.fbx", "1"), asset("c.mat", "2")],
		},
	]
	expect(judge(candidates, [found("a.png", "1"), found("b.fbx", "1"), found("c.mat", "2")]).items).toMatchObject([
		{
			releaseIds: ["r1"],
			state: "installed",
			present: 3,
			total: 3,
			changed: 0,
			mixed: 1,
			mismatch: 0,
			folders: ["X"],
		},
	])
	expect(judge(candidates, [found("a.png", "2"), found("b.fbx", "1"), found("c.mat", "9")]).items).toMatchObject([
		{ releaseIds: ["r2"], changed: 1, mismatch: 0 },
	])
	expect(judge(candidates, [found("a.png", "9"), found("b.fbx", "1")]).items).toMatchObject([
		{ releaseIds: ["r1", "r2"], changed: 1, mismatch: 1 },
	])
})

it("unitypackage ごとに導入の有無を判定する", () => {
	const assets = ["甲", "乙", "丙"].flatMap((entry) => [
		asset(`${entry}1.png`, "1", entry),
		asset(`${entry}2.png`, "1", entry),
	])
	const { items } = judge(
		[{ releaseId: "r", packageId: "p", productId: "p", assets }],
		[found("乙1.png", "1"), found("乙2.png", "1")],
	)
	expect(items).toMatchObject([{ state: "installed", entries: ["乙"], present: 2, total: 2 }])
})

it("同じ商品のバリエーションは、固有の素材があるものだけを示す", () => {
	const variant = (id: string, own: string[]) => ({
		releaseId: id,
		packageId: id,
		productId: "d",
		assets: ["a", "b", "c", ...own].map((name) => asset(name, "1")),
	})
	const candidates = [variant("甲", ["甲1"]), variant("乙", ["乙1"]), variant("丙", ["丙1"])]
	const common = ["a", "b", "c"].map((name) => found(name, "1"))
	const ids = (list: ReturnType<typeof judge>) => list.items.map((i) => i.packageId)

	const one = judge(candidates, [...common, found("乙1", "edited")])
	expect(ids(one)).toEqual(["乙"])
	expect([...one.files.keys()]).toEqual(["乙"])
	expect(one.shared).toBe(0)
	expect(ids(judge(candidates, [...common, found("甲1", "1"), found("丙1", "1")]))).toEqual(["甲", "丙"])
	expect(ids(judge(candidates, common))).toEqual(["甲", "乙", "丙"])
	expect(
		ids(
			judge(
				candidates.map((c) => ({ ...c, productId: c.packageId })),
				[...common, found("乙1", "1")],
			),
		),
	).toEqual(["甲", "乙", "丙"])
})

it("素材の識別番号が同じバリエーションは、内容の一致で区別する", () => {
	const candidates = ["1", "2"].map((body) => ({
		releaseId: body,
		packageId: body,
		productId: "d",
		assets: [asset("a.png", "0"), asset("b.fbx", body)],
	}))
	expect(judge(candidates, [found("a.png", "0"), found("b.fbx", "2")]).items).toMatchObject([
		{ packageId: "2", changed: 0 },
	])
})

it("1つの商品にあるアバター別の unitypackage は、固有の素材があるものだけを示す", () => {
	const assets = ["甲", "乙"].flatMap((entry) => ["a", "b", `${entry}1`].map((name) => asset(name, "1", entry)))
	const candidates = [{ releaseId: "r", packageId: "p", productId: "p", assets }]
	expect(judge(candidates, [found("a", "1"), found("b", "1"), found("乙1", "1")]).items).toMatchObject([
		{ entries: ["乙"], present: 3, total: 3 },
	])
})

it("少数の一致と共通の素材を区別する", () => {
	const assets = ["a", "b", "c", "d", "e"].map((name) => asset(name, "1"))
	const candidates = [
		{ releaseId: "r", packageId: "p", productId: "p", assets },
		{ releaseId: "s", packageId: "q", productId: "q", assets: [asset("a", "1")] },
	]
	expect(judge(candidates, [found("a", "1")])).toMatchObject({
		items: [{ packageId: "q", state: "installed" }],
		shared: 0,
	})
	expect(judge(candidates.slice(0, 1), [found("b", "1")]).items).toMatchObject([
		{ packageId: "p", state: "partial", present: 1, total: 5 },
	])
	expect(judge(candidates, [])).toEqual({ items: [], files: new Map(), shared: 0 })
})

let dir: string
let lib: Library
let projects: Projects
const write = (path: string, body: string) => {
	mkdirSync(dirname(join(dir, path)), { recursive: true })
	writeFileSync(join(dir, path), body)
}
const put = (root: string, path: string, body: string, guid = guidOf(path)) => {
	write(`${root}/${path}`, body)
	write(`${root}/${path}.meta`, `fileFormatVersion: 2\r\nguid: ${guid}\r\n`)
}
async function register(
	name: string,
	version: string,
	files: Record<string, string>,
	product: object = { product: { name } },
) {
	const file = await lib.files.importStream(
		stream(await zip({ [`${name}.unitypackage`]: await unityPackage(files) })),
		`${name}_${version}.zip`,
	)
	const id = lib.releases.saveDraft({
		...product,
		label: "",
		version,
		files: [{ hash: file.hash, kind: "unity" }],
	} as never)
	await lib.releases.finalize(id, true)
	return lib.packages.get(lib.releases.get(id).packageId)
}
const settings = (paths: unknown) => write("alcom/settings.json", JSON.stringify({ userProjects: paths }))

beforeEach(() => {
	dir = tempDir()
	lib = new Library(join(dir, "data"))
	projects = new Projects(lib, join(dir, "alcom"), async () => [])
	mkdirSync(join(dir, "p", "Assets"), { recursive: true })
	write("p/ProjectSettings/ProjectVersion.txt", "m_EditorVersion: 2022.3.22f1\r\n")
})
afterEach(() => {
	projects.unwatch()
	lib.close()
	rmSync(dir, { recursive: true, force: true })
})

it("照合の結果からクレジットを作る", async () => {
	const root = join(dir, "p")
	settings([root])
	const url = "https://booth.pm/ja/items/1"
	const outfit = await register(
		"衣装",
		"1.0.0",
		{ "Assets/S/a.png": "1" },
		{ product: { name: "衣装", shop: "架空の店", url } },
	)
	await register("衣装", "2.0.0", { "Assets/S/a.png": "2" }, { productId: outfit.productId })
	const hair = await register("髪", "1.0.0", { "Assets/H/h.png": "h" })
	const license = (version: string, V: string) =>
		lib.run(
			`UPDATE source_files SET inspection = json_set(inspection, '$.license', json(?)) WHERE hash IN
        (SELECT rf.hash FROM release_files rf JOIN releases r ON r.id = rf.release_id WHERE r.package_id = ? AND r.version = ?)`,
			JSON.stringify({
				kind: "vn3",
				base: "1.10",
				terms: { V: { level: V === "不要" ? "allow" : "limited", text: V } },
			}),
			outfit.id,
			version,
		)
	license("1.0.0", "表記してください")
	license("2.0.0", "不要")
	put("p/Assets", "S/a.png", "1", guidOf("Assets/S/a.png"))
	put("p/Assets", "H/h.png", "h", guidOf("Assets/H/h.png"))
	write(
		"p/Packages/vpm-manifest.json",
		JSON.stringify({
			locked: { "com.example.tool": { version: "1.2.3" }, "com.vrchat.base": { version: "3.7.0" } },
		}),
	)
	write(
		"p/Packages/com.example.tool/package.json",
		'{"displayName":"道具","author":{"name":"架空の作者"},"repository":{"url":"git+https://example.com/tool.git"}}',
	)
	write("p/Packages/com.vrchat.base/package.json", '{"displayName":"VRChat SDK - Base","author":"VRChat"}')
	const id = projectId(root)
	await projects.start(id)

	expect(credits(lib, await projects.detail(id), projects.used(id), projects.extras(id))).toEqual({
		project: "p",
		products: [
			{
				productId: outfit.productId,
				name: "衣装",
				shop: "架空の店",
				url,
				versions: ["1.0.0"],
				credit: "required",
				condition: "表記してください",
			},
			{
				productId: hair.productId,
				name: "髪",
				shop: "",
				url: "",
				versions: ["1.0.0"],
				credit: "unknown",
				condition: "",
			},
		],
		packages: [
			{ name: "com.vrchat.base", displayName: "VRChat SDK - Base", version: "3.7.0", author: "VRChat", url: "" },
			{
				name: "com.example.tool",
				displayName: "道具",
				version: "1.2.3",
				author: "架空の作者",
				url: "https://example.com/tool",
			},
		],
		extras: [],
	})
})

it("プロジェクトの素材を、移動と変更の有無を含めて照合する", async () => {
	const root = join(dir, "p")
	settings([root])
	const pkg = await register("衣装", "1.0.0", { "Assets/S/a.png": "1", "Assets/S/b.mat": "1", "Assets/S": null })
	await register("衣装", "2.0.0", { "Assets/S/a.png": "2", "Assets/S/b.mat": "1" }, { productId: pkg.productId })
	put("p/Assets", "Moved/a.png", "1", guidOf("Assets/S/a.png"))
	put("p/Assets", "Moved/b.mat", "edited", guidOf("Assets/S/b.mat"))
	put("p/Assets", "Own/c.png", "c")
	put("p/Assets", "Avatance/帽子/d.png", "d")
	write(
		"p/Packages/vpm-manifest.json",
		JSON.stringify({ locked: { "com.example.tool": { version: "1.2.3" }, [pkg.vpmName]: { version: "2.0.0" } } }),
	)
	write("p/Packages/com.example.tool/package.json", '{"displayName":"道具"}')

	const id = projectId(root)
	expect(await projects.detail(id)).toMatchObject({
		project: {
			unity: "2022.3.22f1",
			alcom: true,
			scannedAt: null,
			count: null,
			createdAt: expect.any(String),
			modifiedAt: expect.any(String),
		},
		items: [],
		error: null,
	})
	await projects.start(id)
	const detail = await projects.detail(id)
	expect(detail.items.find((i) => i.place === "assets")).toMatchObject({
		name: "衣装",
		versions: ["1.0.0"],
		newer: "2.0.0",
		present: 2,
		total: 2,
		changed: 1,
		mismatch: 0,
		folders: ["Moved"],
		duplicate: true,
	})
	expect(detail.items.find((i) => i.place === "packages")).toMatchObject({
		versions: ["2.0.0"],
		newer: null,
		duplicate: true,
	})
	expect(detail).toMatchObject({
		packages: [{ name: "com.example.tool", displayName: "道具", version: "1.2.3" }],
		unknown: [{ name: "Own", files: 1 }],
		placed: [{ folder: "帽子", files: 1 }],
		scanning: false,
	})
	expect(await projects.uses(pkg.productId)).toHaveLength(2)

	projects.setMistaken(id, [pkg.id], true)
	const marked = await projects.detail(id)
	expect(marked.mistaken).toEqual([{ packageId: pkg.id, name: "衣装" }])
	expect(marked.items).toMatchObject([{ place: "packages", duplicate: false }])
	expect(marked.project).toMatchObject({ count: 1, updates: 0 })
	expect(await projects.uses(pkg.productId)).toHaveLength(1)
	projects.setMistaken(id, [pkg.id], false)
	expect(await projects.detail(id)).toMatchObject({ mistaken: [], project: { count: 2 } })
	expect(() => projects.setMistaken("none", [pkg.id], true)).toThrow("見つかりません")

	write("p/Assets/Moved/a.png", "2")
	await projects.start(id)
	expect((await projects.detail(id)).items.find((i) => i.place === "assets")!.versions).toEqual(["2.0.0"])
	expect(readFileSync(join(root, "Assets/Moved/b.mat"), "utf8")).toBe("edited")
})

it("一覧に更新の件数、アバター、お気に入り、メモを示す", async () => {
	const root = join(dir, "p")
	settings([root])
	const pkg = await register("素体", "1.0.0", { "Assets/B/a.png": "1" })
	await register("素体", "2.0.0", { "Assets/B/a.png": "2" }, { productId: pkg.productId })
	lib.avatars.link("架空のアバター", pkg.productId)
	put("p/Assets", "B/a.png", "1", guidOf("Assets/B/a.png"))
	const id = projectId(root)
	expect((await projects.list()).projects[0]).toMatchObject({ updates: null, avatars: [], favorite: false })
	await projects.start(id)
	await projects.mark(id, { favorite: true, note: "撮影用" })
	expect((await projects.list()).projects[0]).toMatchObject({
		updates: 1,
		avatars: ["架空のアバター"],
		favorite: true,
		note: "撮影用",
	})
	expect(await projects.usage()).toEqual({ [pkg.productId]: ["p"] })
	expect(await projects.updates()).toMatchObject([{ projectId: id, projectName: "p", item: { newer: "2.0.0" } }])
	const hide = (hidden: boolean) =>
		lib.products.bulk([pkg.productId], { patch: { hidden }, addTags: [], removeTags: [], addAvatars: [] })
	hide(true)
	await projects.start(id)
	expect((await projects.detail(id)).items).toEqual([])
	expect(await projects.updates()).toEqual([])
	expect((await projects.list()).projects.find((p) => p.id === id)).toMatchObject({ count: 0, updates: 0 })
	expect(projects.used(id)).toMatchObject([{ productId: pkg.productId }])
	lib.products.trash(pkg.productId, true)
	lib.products.trash(pkg.productId, false)
	expect((await projects.detail(id)).items).toMatchObject([{ productId: pkg.productId }])
	await projects.mark(id, { favorite: false })
	expect((await projects.list()).projects[0]).toMatchObject({ favorite: false, note: "撮影用" })
	const extras = [{ name: "波の音", by: "架空の作者", url: "" }]
	expect(projects.extras(id)).toEqual([])
	const { projects: before } = lib.revisions()
	await projects.mark(id, { extras })
	expect(lib.revisions().projects).toBe(before)
	await projects.start(id)
	expect(credits(lib, await projects.detail(id), projects.used(id), projects.extras(id)).extras).toEqual(extras)
	expect((await projects.list()).projects[0]).toMatchObject({ note: "撮影用" })
	await expect(projects.mark("0000000000000000", { favorite: true })).rejects.toThrow("見つかりません")
})

it("Unity が起動していないときに、照合が古いプロジェクトから1件ずつ照合する", async () => {
	mkdirSync(join(dir, "q", "Assets"), { recursive: true })
	const [p, q] = [join(dir, "p"), join(dir, "q")]
	settings([p, q])
	let running: UnityProject[] = [{ name: "p", path: p }]
	projects = new Projects(lib, join(dir, "alcom"), async () => running)
	expect(await projects.startIdle(0)).toBe(false)
	running = []
	await projects.start(projectId(p))
	expect(await projects.startIdle(60_000)).toBe(true)
	const scanned = async () => (await projects.list()).projects.map((x) => !!x.scannedAt)
	expect(await scanned()).toEqual([true, true])
	expect(await projects.startIdle(60_000)).toBe(false)
	expect(await projects.startAll()).toBe(2)
	expect(await projects.portraits.offer(true)).toMatchObject({ target: null, scan: { total: 2 } })
	while ((await projects.portraits.offer(true)).scan) await new Promise((resolve) => setTimeout(resolve, 10))
	expect(projects.busy).toBe(false)
	running = [{ name: "p", path: p }]
	expect(await projects.portraits.offer(false)).toEqual({ target: null, left: 0, scan: null })
})

it("プロジェクトのサムネイルを設定し、元に戻すと画像を消す", async () => {
	const root = join(dir, "p")
	settings([root])
	const id = projectId(root)
	const shown = async () => (await projects.detail(id)).project
	expect(await shown()).toMatchObject({ thumbnail: null, covered: false })
	await projects.setCover(id, dataUrl(webp("a")))
	const { thumbnail, covered } = await shown()
	expect(covered).toBe(true)
	expect(readFileSync(lib.thumbnails.path(thumbnail!))).toEqual(webp("a"))
	await projects.setCover(id, null)
	expect(await shown()).toMatchObject({ thumbnail: null, covered: false })
	expect(existsSync(lib.thumbnails.path(thumbnail!))).toBe(false)
	await expect(projects.setCover("none", null)).rejects.toThrow("見つかりません")
})

it("ALCOM の一覧、起動中、手動の追加を1件にまとめる", async () => {
	const root = join(dir, "p")
	projects = new Projects(lib, join(dir, "alcom"), async () => [
		{ name: "p", path: `${root.replaceAll("\\", "/").toUpperCase()}/` },
		{ name: "", path: "" },
	])
	expect(await projects.list()).toEqual({ projects: [], error: "VCC・ALCOM のプロジェクト一覧が見つかりません。" })
	write("alcom/settings.json", "{")
	expect((await projects.list()).error).toContain("失敗")
	settings([root, 1, "relative"])
	await projects.refreshRunning()
	const id = await projects.add(root)
	expect(await projects.list()).toMatchObject({
		projects: [{ id, name: "p", alcom: true, manual: true, running: true, missing: false }],
		error: null,
	})
	projects.remove(id)
	expect(() => projects.remove(id)).toThrow()
})

it("ALCOM のデータベースのプロジェクトを加え、形式が違っても一覧を返す", async () => {
	const root = join(dir, "p")
	const other = join(dir, "q")
	mkdirSync(join(dir, "alcom", "vrc-get"), { recursive: true })
	const db = new DatabaseSync(join(dir, "alcom", "vrc-get", "vrc-get.db"))
	db.exec("CREATE TABLE projects (id INTEGER PRIMARY KEY, path TEXT, display_name TEXT)")
	db.prepare("INSERT INTO projects (path) VALUES (?), (?), (?), (NULL)").run(root, other, "relative")
	db.close()
	expect(await projects.list()).toMatchObject({ projects: [{ name: "p", alcom: true }, { name: "q" }], error: null })
	settings([root])
	expect((await projects.list()).projects).toHaveLength(2)
	const broken = new DatabaseSync(join(dir, "alcom", "vrc-get", "vrc-get.db"))
	broken.exec("DROP TABLE projects; CREATE TABLE projects (id INTEGER PRIMARY KEY, location TEXT)")
	broken.close()
	expect(await projects.list()).toMatchObject({ projects: [{ name: "p" }], error: null })
	writeFileSync(join(dir, "alcom", "vrc-get", "vrc-get.db"), "not a database")
	expect(await projects.list()).toMatchObject({ projects: [{ name: "p" }], error: null })
})

it("一覧にない場所と、プロジェクト以外のフォルダを拒否する", async () => {
	settings([])
	await expect(projects.add(join(dir, "data"))).rejects.toThrow("Unity のプロジェクトではありません")
	await expect(projects.add("p")).rejects.toThrow("ドライブ名")
	await expect(projects.start(projectId(join(dir, "p")))).rejects.toThrow("見つかりません")
	await expect(projects.detail(projectId(join(dir, "p")))).rejects.toThrow("見つかりません")
})

it("リンク先のフォルダを走査しない", async () => {
	const root = join(dir, "p")
	settings([root])
	put("outside", "x.png", "1")
	symlinkSync(join(dir, "outside"), join(root, "Assets", "Linked"), "junction")
	await projects.start(projectId(root))
	expect((await projects.detail(projectId(root))).unknown).toEqual([])
})

const tree = (path: string) =>
	readdirSync(path, { recursive: true, withFileTypes: true })
		.filter((e) => e.isFile())
		.map((e) => [
			relative(path, join(e.parentPath, e.name)).replaceAll("\\", "/"),
			readFileSync(join(e.parentPath, e.name), "utf8"),
		])
		.sort()
async function ready(files: Record<string, string | null>) {
	const root = join(dir, "p")
	settings([root])
	const pkg = await register("衣装", "1.0.0", files as Record<string, string>)
	const id = projectId(root)
	const input = (version = pkg.releases[0]!) => ({
		releaseId: version.id,
		hash: version.files[0]!.hash,
		entry: "衣装.unitypackage",
	})
	return { root, pkg, id, input }
}
const kinds = (plan: InstallPlan) => Object.fromEntries(plan.items.map((i) => [i.path, i.kind]))

it("素材を GUID とともに配置する", async () => {
	const { root, pkg, id, input } = await ready({ "Assets/S": null, "Assets/S/a.png": "1", "Assets/S/色/b.mat": "1" })
	const before = tree(root)
	const plan = await projects.installer.plan(id, [input()])
	expect(tree(root)).toEqual(before)
	expect(kinds(plan)).toEqual({ "Assets/S/a.png": "add", "Assets/S/色/b.mat": "add" })
	expect(await projects.installer.install(id, plan.id, "none")).toEqual({ added: 2, replaced: 0, backup: null })
	expect(readFileSync(join(root, "Assets/S/a.png"), "utf8")).toBe("1")
	for (const path of ["Assets/S", "Assets/S/a.png", "Assets/S/色/b.mat"])
		expect(readFileSync(join(root, `${path}.meta`), "utf8")).toContain(guidOf(path))
	await expect(projects.installer.install(id, plan.id, "none")).rejects.toThrow("再度確認")
	await projects.start(id)
	expect((await projects.detail(id)).items).toMatchObject([{ present: 2, total: 2, changed: 0 }])
	projects.setMistaken(id, [pkg.id], true)
	expect((await projects.detail(id)).items).toEqual([])
	const again = await projects.installer.plan(id, [input()])
	await projects.installer.install(id, again.id, "none")
	expect((await projects.detail(id)).items).toMatchObject([{ packageId: pkg.id }])
})

it("複数の商品をまとめて配置し、重複時は後の商品を優先する", async () => {
	const { root, id, input } = await ready({ "Assets/S/a.png": "1", "Assets/Shared/t.shader": "old" })
	const hair = await register("髪", "1.0.0", { "Assets/H/h.png": "h", "Assets/Shared/t.shader": "new" })
	const second = {
		releaseId: hair.releases[0]!.id,
		hash: hair.releases[0]!.files[0]!.hash,
		entry: "髪.unitypackage",
	}
	const plan = await projects.installer.plan(id, [input(), second])
	expect(kinds(plan)).toEqual({ "Assets/S/a.png": "add", "Assets/H/h.png": "add", "Assets/Shared/t.shader": "add" })
	await projects.installer.install(id, plan.id, "none")
	expect(readFileSync(join(root, "Assets/Shared/t.shader"), "utf8")).toBe("new")
	expect(readFileSync(join(root, "Assets/H/h.png"), "utf8")).toBe("h")
})

it("商品への参照を調べ、商品のファイルだけを保管して削除する", async () => {
	const { root, pkg, id } = await ready({ "Assets/S": null, "Assets/S/a.png": "1", "Assets/S/色/b.mat": "1" })
	put("p/Assets", "S/a.png", "1", guidOf("Assets/S/a.png"))
	put("p/Assets", "S/色/b.mat", "1", guidOf("Assets/S/色/b.mat"))
	put("p/Assets", "S/mine.txt", "own")
	write("p/Assets/S.meta", `guid: ${guidOf("Assets/S")}\r\n`)
	write("p/Assets/S/色.meta", `guid: ${guidOf("Assets/S/色")}\r\n`)
	write(
		"p/Assets/Scene.unity",
		`%YAML 1.1\r\n  m_Texture: {fileID: 2800000, guid: ${guidOf("Assets/S/a.png")}, type: 3}\r\n`,
	)
	write(
		"p/Assets/Other.prefab",
		"%YAML 1.1\r\n  m_Script: {fileID: 1, guid: 0123456789abcdef0123456789abcdef, type: 3}\r\n",
	)
	put("p/Assets", "Model.fbx", "fbx")
	write(
		"p/Assets/Model.fbx.meta",
		`guid: ${guidOf("Model")}\r\n  externalObjects:\r\n    second: {fileID: 2100000, guid: ${guidOf("Assets/S/色/b.mat")}, type: 2}\r\n`,
	)
	await projects.start(id)
	expect(await projects.remover.references(id, pkg.id)).toEqual([
		{ path: "Model.fbx.meta", count: 1 },
		{ path: "Scene.unity", count: 1 },
	])
	const { removed, backup } = await projects.remover.remove(id, pkg.id)
	expect(removed).toBe(2)
	expect(tree(join(root, "Assets", "S"))).toEqual([
		["mine.txt", "own"],
		["mine.txt.meta", expect.any(String)],
	])
	expect(existsSync(join(root, "Assets", "S", "色"))).toBe(false)
	expect(existsSync(join(root, "Assets", "S", "色.meta"))).toBe(false)
	expect(tree(join(backup, "Assets")).map(([path]) => path)).toEqual([
		"S/a.png",
		"S/a.png.meta",
		"S/色.meta",
		"S/色/b.mat",
		"S/色/b.mat.meta",
	])
	await projects.start(id)
	expect((await projects.detail(id)).items).toEqual([])
	await expect(projects.remover.remove(id, pkg.id)).rejects.toThrow("削除対象")
})

it("移動済みの素材を同じ場所で更新し、元のファイルを保存する", async () => {
	const { root, pkg, id } = await ready({ "Assets/S/a.png": "1", "Assets/S/b.mat": "1", "Assets/S/gone.png": "1" })
	put("p/Assets", "M/a.png", "1", guidOf("Assets/S/a.png"))
	put("p/Assets", "M/b.mat", "edited", guidOf("Assets/S/b.mat"))
	put("p/Assets", "M/gone.png", "1", guidOf("Assets/S/gone.png"))
	const next = (
		await register(
			"衣装",
			"2.0.0",
			{ "Assets/S/a.png": "2", "Assets/S/b.mat": "2", "Assets/S/c.png": "2" },
			{ productId: pkg.productId },
		)
	).releases[0]!
	await projects.start(id)
	const ask = () =>
		projects.installer.plan(id, [{ releaseId: next.id, hash: next.files[0]!.hash, entry: "衣装.unitypackage" }])
	let plan = await ask()
	expect(kinds(plan)).toEqual({ "Assets/M/a.png": "old", "Assets/M/b.mat": "edited", "Assets/S/c.png": "add" })
	expect(plan.leftover).toEqual(["Assets/M/gone.png"])
	const done = await projects.installer.install(id, plan.id, "old")
	expect(done).toMatchObject({ added: 1, replaced: 1 })
	expect(readFileSync(join(done.backup!, "Assets/M/a.png"), "utf8")).toBe("1")
	expect(["a.png", "b.mat", "gone.png"].map((name) => readFileSync(join(root, "Assets/M", name), "utf8"))).toEqual([
		"2",
		"edited",
		"1",
	])
	plan = await ask()
	expect(kinds(plan)).toEqual({ "Assets/M/a.png": "same", "Assets/M/b.mat": "edited", "Assets/S/c.png": "same" })
	write("p/Assets/M/b.mat", "2")
	await expect(projects.installer.install(id, plan.id, "all")).rejects.toThrow("再度確認")
	const only = await projects.installer.plan(id, [
		{
			releaseId: next.id,
			hash: next.files[0]!.hash,
			entry: "衣装.unitypackage",
			guids: [guidOf("Assets/S/a.png")],
		},
	])
	expect(kinds(only)).toEqual({ "Assets/M/a.png": "same" })
})

it.each(["assets-only", "assets"] as const)(
	"配布インデックスの素材（%s）を、移行前の素材に上書きして導入する",
	async (placement) => {
		const { root, pkg, id, input } = await ready({ "Assets/S/a.cs": "1", "Assets/S/b.png": "1" })
		await projects.installer.install(id, (await projects.installer.plan(id, [input()])).id, "none")
		const next = await lib.files.importStream(
			stream(
				await zip({
					"衣装.unitypackage": await unityPackage({
						"Assets/S/a.cs": "2",
						"Assets/S/b.png": "1",
						"Assets/S/c.png": "1",
					}),
				}),
			),
			"next.zip",
		)
		const key = createKey()
		const source = { packageId: "com.shop.tool", url: "https://shop.example/index.json", publicKey: key.publicKey }
		const versions = [
			[pkg.releases[0]!.files[0]!.hash, "1.0.0"],
			[next.hash, "2.0.0"],
		].map(([sha256, version]) => ({
			version: version!,
			description: "",
			unity: "2022.3",
			dependencies: {},
			placement,
			files: [{ url: "https://booth.pm/downloadables/1", filename: "a.zip", sha256: sha256! }],
		}))
		const indexes = new Indexes(lib, async () =>
			seal(
				{
					type: "avatance-index",
					schemaVersion: 1,
					packageId: source.packageId,
					indexUrl: source.url,
					sequence: 1,
					issuedAt: "2026-01-01T00:00:00.000Z",
					name: "道具",
					author: "",
					versions,
				},
				key.secret,
			),
		)
		const product = lib.products.create({ name: "道具", kind: "indexed" })
		await indexes.subscribe(source, () => product)
		migrate(lib, pkg.id, product)
		await projects.start(id)
		expect((await projects.detail(id)).items).toMatchObject([
			{
				productId: product,
				name: "道具",
				versions: ["1.0.0"],
				newer: "2.0.0",
				migrated: false,
				place: "assets",
				releaseIds: ["1.0.0"],
				placement,
			},
		])

		const ask = (version: string, hash = next.hash) =>
			projects.installer.plan(id, [{ packageId: source.packageId, version, hash, entry: "衣装.unitypackage" }])
		await expect(ask("1.0.0")).rejects.toThrow("見つかりません")
		const plan = await ask("2.0.0")
		expect(kinds(plan)).toEqual({ "Assets/S/a.cs": "old", "Assets/S/b.png": "same", "Assets/S/c.png": "add" })
		expect(await projects.installer.install(id, plan.id, "old")).toMatchObject({ added: 1, replaced: 1 })
		expect(readFileSync(join(root, "Assets/S/a.cs"), "utf8")).toBe("2")
		await projects.start(id)
		expect(await projects.uses(product)).toMatchObject([{ versions: ["2.0.0"], place: "assets", migrated: false }])
	},
)

it("手持ちにないバージョンを、販売者のフィンガープリントで判定する", async () => {
	const root = join(dir, "p")
	settings([root])
	const v1 = { "Assets/S/a.png": "1", "Assets/S/b.mat": "1", "Assets/S/d.png": "1" }
	const v2 = { "Assets/S/a.png": "2", "Assets/S/b.mat": "2", "Assets/S/c.png": "2", "Assets/S/d.png": "1" }
	const file = await lib.files.importStream(
		stream(await zip({ "衣装.unitypackage": await unityPackage(v1) })),
		"v1.zip",
	)
	const key = createKey()
	const source = { packageId: "com.shop.outfit", url: "https://shop.example/index.json", publicKey: key.publicKey }
	const assets = Object.entries(v2).map(([path, body]) => ({ guid: guidOf(path), sha256: sha256(body) }))
	const indexes = new Indexes(lib, async () =>
		seal(
			{
				type: "avatance-index",
				schemaVersion: 1,
				packageId: source.packageId,
				indexUrl: source.url,
				sequence: 1,
				issuedAt: "2026-01-01T00:00:00.000Z",
				name: "衣装",
				author: "",
				versions: [
					[file.hash, "1.0.0", undefined],
					["f".repeat(64), "2.0.0", buildFingerprint(source.packageId, assets)],
				].map(([hash, version, fingerprint]) => ({
					version,
					description: "",
					unity: "2022.3",
					dependencies: {},
					...(fingerprint ? { fingerprint } : {}),
					files: [{ url: "https://booth.pm/downloadables/1", filename: "a.zip", sha256: hash }],
				})),
			},
			key.secret,
		),
	)
	const product = lib.products.create({ name: "衣装", kind: "indexed" })
	await indexes.subscribe(source, () => product)
	const id = projectId(root)

	put("p/Assets", "S/a.png", "2", guidOf("Assets/S/a.png"))
	put("p/Assets", "S/b.mat", "edited", guidOf("Assets/S/b.mat"))
	put("p/Assets", "S/d.png", "1", guidOf("Assets/S/d.png"))
	write("p/Assets/S/c.png", "2")
	write("p/Assets/S/c.png.meta", `fileFormatVersion: 2\r\nguid: ${"0".repeat(32)}\r\n`)
	put("p/Assets", "S/own.png", "own")
	await projects.start(id)
	expect((await projects.detail(id)).items).toMatchObject([
		{
			versions: ["2.0.0"],
			releaseIds: ["2.0.0"],
			unowned: true,
			state: "installed",
			present: 4,
			total: 4,
			changed: 1,
			size: 9,
		},
	])

	put("p/Assets", "S/a.png", "1", guidOf("Assets/S/a.png"))
	put("p/Assets", "S/b.mat", "1", guidOf("Assets/S/b.mat"))
	rmSync(join(root, "Assets/S/c.png"))
	await projects.start(id)
	expect((await projects.detail(id)).items).toMatchObject([{ versions: ["1.0.0"], unowned: false }])
	expect(projects.files(id, source.packageId)).toEqual([
		{ path: "S/a.png", guid: guidOf("Assets/S/a.png"), size: 1, state: "same" },
		{ path: "S/b.mat", guid: guidOf("Assets/S/b.mat"), size: 1, state: "same" },
		{ path: "S/d.png", guid: guidOf("Assets/S/d.png"), size: 1, state: "same" },
	])
	put("p/Assets", "S/a.png", "2", guidOf("Assets/S/a.png"))
	await projects.start(id)
	expect((await projects.detail(id)).items).toMatchObject([{ versions: ["2.0.0"], mixed: 1, changed: 0 }])
	expect(projects.files(id, source.packageId).find((f) => f.state !== "same")).toMatchObject({
		path: "S/b.mat",
		state: "mixed",
	})
	rmSync(join(root, "Assets/S/a.png"))
	await projects.start(id)
	expect(projects.files(id, source.packageId).filter((f) => f.state !== "same")).toMatchObject([
		{ path: "S/a.png", guid: guidOf("Assets/S/a.png"), state: "missing" },
	])
})

it("フィンガープリントからは中身を持たない値を判定できない", () => {
	const print = buildFingerprint("com.shop.outfit", [{ guid: "a".repeat(32), sha256: sha256("1") }])
	const filter = new Filter("com.shop.outfit", print)
	expect([
		filter.has(byGuid("a".repeat(32), sha256("1"))),
		filter.has(byContent(sha256("1"))),
		new Filter("com.other", print).has(byContent(sha256("1"))),
	]).toEqual([true, true, false])
	const misses = Array.from({ length: 2000 }, (_, i) => filter.has(byContent(sha256(`x${i}`)))).filter(Boolean)
	expect(misses.length).toBeLessThan(20)
})

it("フィンガープリントの形式は配布済みのものと同じ", () => {
	const assets = [
		{ guid: "a".repeat(32), sha256: sha256("1") },
		{ guid: "b".repeat(32), sha256: sha256("2") },
	]
	expect(buildFingerprint("com.shop.outfit", assets)).toEqual({ count: 2, hashes: 8, data: "RikngpHg7lg=" })
})

it("Assets の商品に必要なパッケージの不足を示す", async () => {
	const root = join(dir, "p")
	settings([root])
	await register(
		"衣装",
		"1.0.0",
		{ "Assets/S/a.png": "1" },
		{
			product: { name: "衣装" },
			deps: { "jp.example.shader": ">=1.7.0", "com.example.tool": "^1.0.0", "com.example.base": "1.x" },
		},
	)
	put("p/Assets", "S/a.png", "1", guidOf("Assets/S/a.png"))
	write(
		"p/Packages/vpm-manifest.json",
		JSON.stringify({
			locked: { "jp.example.shader": { version: "1.6.0" }, "com.example.tool": { version: "1.2.3" } },
		}),
	)
	const id = projectId(root)
	await projects.start(id)
	expect((await projects.detail(id)).items.find((i) => i.place === "assets")?.needs).toEqual([
		{ name: "jp.example.shader", label: "jp.example.shader", range: ">=1.7.0", version: "1.6.0" },
		{ name: "com.example.base", label: "com.example.base", range: "1.x", version: null },
	])
})

it("導入前に、必要なパッケージの不足と導入済みのバリエーションを示す", async () => {
	const root = join(dir, "p")
	settings([root])
	const deps = { "jp.example.shader": ">=1.7.0" }
	const files = (own: string) => ({ "Assets/S/a.png": "1", "Assets/S/b.fbx": own, [`Assets/S/${own}.prefab`]: own })
	const first = await register("衣装", "1.0.0", files("甲"), { product: { name: "衣装" }, packageName: "甲用", deps })
	const variant = { productId: first.productId, packageName: "乙用", deps }
	const second = await register("衣装", "1.0.0", files("乙"), variant)
	const id = projectId(root)
	const refs = [first, second].map((p) => ({ releaseId: p.releases[0]!.id }))
	const needs = [{ name: "jp.example.shader", label: "jp.example.shader", range: ">=1.7.0", version: null }]
	expect(await projects.check(id, refs)).toEqual({ needs, variants: [], programs: null })

	for (const [path, body] of Object.entries(files("甲"))) write(`p/${path}`, body)
	for (const path of Object.keys(files("甲")))
		write(`p/${path}.meta`, `fileFormatVersion: 2\nguid: ${guidOf(path)}\n`)
	write("p/Packages/vpm-manifest.json", JSON.stringify({ locked: { "jp.example.shader": { version: "1.7.0" } } }))
	await projects.start(id)
	expect(await projects.check(id, refs.slice(1))).toEqual({ needs: [], variants: ["甲用"], programs: null })
	expect(await projects.check(id, refs.slice(0, 1))).toEqual({ needs: [], variants: [], programs: null })
	expect(await projects.check(id, refs)).toEqual({ needs: [], variants: [], programs: null })

	const [release] = second.releases
	const input = { releaseId: release!.id, hash: release!.files[0]!.hash, entry: "衣装.unitypackage" }
	const plan = await projects.installer.plan(id, [input])
	expect(kinds(plan)).toEqual({ "Assets/S/a.png": "same", "Assets/S/b.fbx": "old", "Assets/S/乙.prefab": "add" })
	expect(plan.leftover).toEqual([])
	write("p/Assets/S/b.fbx", "edited")
	expect(kinds(await projects.installer.plan(id, [input]))).toMatchObject({ "Assets/S/b.fbx": "edited" })
})

it("衝突、ALCOM の素材、重複した導入を検出する", async () => {
	const { root, pkg, id, input } = await ready({ "Assets/S/a.png": "1", "Assets/S/lib.shader": "1" })
	put("p/Packages", "com.lib/lib.shader", "9", guidOf("Assets/S/lib.shader"))
	expect(kinds(await projects.installer.plan(id, [input()]))).toEqual({
		"Assets/S/a.png": "add",
		"Packages/com.lib/lib.shader": "managed",
	})
	write("p/Assets/s/A.png", "own")
	const plan = await projects.installer.plan(id, [input()])
	expect(kinds(plan)["Assets/S/a.png"]).toBe("conflict")
	await expect(projects.installer.install(id, plan.id, "all")).rejects.toThrow("同じ場所")
	expect(readFileSync(join(root, "Assets/s/A.png"), "utf8")).toBe("own")
	write("p/Packages/vpm-manifest.json", JSON.stringify({ locked: { [pkg.vpmName]: { version: "1.0.0" } } }))
	await expect(projects.installer.plan(id, [input()])).rejects.toThrow("Packages に導入済み")
})

it("不正な場所とリンク先への配置を拒否する", async () => {
	for (const path of ["Assets/../../x.png", "Packages/x/a.png", "C:/x.png", "Assets/con.png"]) {
		const { id, input } = await ready({ [path]: "1" })
		await expect(projects.installer.plan(id, [input()])).rejects.toThrow(/不可能/)
	}
	const { root, id, input } = await ready({ "Assets/Linked/a.png": "1" })
	mkdirSync(join(dir, "outside"))
	symlinkSync(join(dir, "outside"), join(root, "Assets", "Linked"), "junction")
	expect(kinds(await projects.installer.plan(id, [input()]))).toEqual({ "Assets/Linked/a.png": "conflict" })
})

it("起動中と不明な状態では配置しない", async () => {
	const { root, id, input } = await ready({ "Assets/S/a.png": "1" })
	const answer = async (value: UnityProject[] | null) => {
		projects = new Projects(lib, join(dir, "alcom"), async () => value)
		return projects.state(id)
	}
	const own = { name: "p", path: root }
	const other = { name: "q", path: join(dir, "q") }
	expect(await answer([other])).toBe("closed")
	expect(await answer([own, other])).toBe("crowded")
	expect(await answer([own])).toBe("open")
	await expect(projects.installer.plan(id, [input()])).rejects.toThrow("Unity で開かれています")
	await expect(answer(null)).rejects.toThrow("特定できない")
	await expect(answer([{ name: "", path: "" }])).rejects.toThrow("特定できない")
	let running: UnityProject[] = []
	projects = new Projects(lib, join(dir, "alcom"), async () => running)
	const plan = await projects.installer.plan(id, [input()])
	running = [own]
	await expect(projects.installer.install(id, plan.id, "none")).rejects.toThrow("Unity で開かれています")
	expect(tree(join(root, "Assets"))).toEqual([])
})

it("Unity Hub の設定から、プロジェクトのバージョンの Unity を探して起動する", async () => {
	const root = join(dir, "p")
	settings([root])
	write("pf/Unity/Hub/Editor/2022.3.22f1/Editor/Unity.exe", "")
	write("pf/Unity/Hub/Editor/2019.4.31f1/Editor/Unity.exe", "")
	write("pf/Unity/Hub/Editor/broken/Editor/readme.txt", "")
	write("second/6000.0.1f1/Editor/Unity.exe", "")
	write("manual/Unity.exe", "")
	write("roaming/UnityHub/secondaryInstallPath.json", JSON.stringify(join(dir, "second")))
	write(
		"roaming/UnityHub/editors-v2.json",
		JSON.stringify({
			data: [{ version: "2022.3.6f1", location: [join(dir, "manual/Unity.exe")] }, { version: "x" }],
		}),
	)
	const editors = await findEditors({ programFiles: join(dir, "pf"), appData: join(dir, "roaming") })
	expect([...editors.keys()].sort()).toEqual(["2019.4.31f1", "2022.3.22f1", "2022.3.6f1", "6000.0.1f1"])
	expect(editors.get("2022.3.6f1")).toBe(join(dir, "manual/Unity.exe"))

	const launched: [string, string[]][] = []
	let running: UnityProject[] = []
	const open = (found: Map<string, string>) =>
		new Projects(lib, join(dir, "alcom"), async () => running, {
			find: async () => found,
			launch: (exe, args) => launched.push([exe, args]),
		}).openUnity(projectId(root))
	expect(await open(editors)).toEqual({ version: "2022.3.22f1" })
	expect(launched).toEqual([[join(dir, "pf/Unity/Hub/Editor/2022.3.22f1/Editor/Unity.exe"), ["-projectPath", root]]])
	await expect(open(new Map())).rejects.toThrow("Unity 2022.3.22f1 が見つかりません")
	running = [{ name: "p", path: root }]
	await expect(open(editors)).rejects.toThrow("すでに Unity で開いています")
	expect(launched).toHaveLength(1)
})

it("画面を開いている間は、Assets の変更を検知して照合し直す", async () => {
	const root = join(dir, "p")
	settings([root])
	await register("衣装", "1.0.0", { "Assets/S/a.png": "1" })
	const id = projectId(root)
	projects.watcher.quiet = 50
	await projects.start(id)
	expect((await projects.detail(id)).items).toEqual([])
	expect(await projects.watch(id)).toMatchObject({ scanning: false, scannedAt: expect.any(String) })
	put("p/Assets", "S/a.png", "1", guidOf("Assets/S/a.png"))
	await expect.poll(async () => (await projects.detail(id)).items.length, { timeout: 5000 }).toBe(1)
	projects.unwatch(id)
	put("p/Assets", "S/b.png", "2")
	rmSync(join(root, "Assets", "S", "a.png"))
	await new Promise((resolve) => setTimeout(resolve, 300))
	expect((await projects.detail(id)).items).toMatchObject([{ present: 1 }])
})

it("VRChat SDK からアバターとワールドのプロジェクトを区別する", async () => {
	const root = join(dir, "p")
	settings([root])
	const kind = async () => (await projects.list()).projects[0]!.kind
	expect(await kind()).toBe(null)
	write(
		"p/Packages/vpm-manifest.json",
		JSON.stringify({ dependencies: { "com.vrchat.avatars": { version: "3.10.1" } } }),
	)
	expect(await kind()).toBe("avatar")
	write("p/Packages/vpm-manifest.json", JSON.stringify({ locked: { "com.vrchat.worlds": { version: "3.10.1" } } }))
	expect(await kind()).toBe("world")
})

it("途中で失敗した場合は元の状態に戻す", async () => {
	const root = join(dir, "p")
	put("p/Assets", "old.png", "1")
	write("new", "2")
	const before = tree(root)
	const item = (path: string, kind: "add" | "old", source: string) => ({
		guid: guidOf(path),
		path,
		kind,
		source,
		meta: kind === "add" ? "guid" : null,
		size: 1,
	})
	const items = [
		item("Assets/N/M/a.png", "add", join(dir, "new")),
		item("Assets/old.png", "old", join(dir, "new")),
		item("Assets/old.png", "old", join(dir, "none")),
	]
	await expect(
		place(
			root,
			items,
			() => true,
			join(dir, "backup"),
			() => {},
		),
	).rejects.toThrow("元の状態に戻しました")
	expect(tree(root)).toEqual(before)
	expect(existsSync(join(root, "Assets/N"))).toBe(false)
})

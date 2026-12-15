import { readdirSync, createReadStream, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs"
import { join } from "node:path"
import { expect, it } from "vitest"
import { Bundler } from "../server/lib/bundle"
import { Library } from "../server/lib/library"
import { assetPath, placeAsset } from "../server/lib/placement"
import { parseUnityProjects } from "../server/lib/unity-projects"
import { extractAsset, extractAssets, mergePackages, packAsset } from "../server/lib/unitypackage"
import { guidOf, stream, tempDir, unityPackage, zip } from "./fixtures"

it("起動中のプロジェクトを列挙し、補助プロセスを除外する", () => {
	expect(
		parseUnityProjects([
			'"C:\\Unity\\Unity.exe"  "-projectPath" "D:\\作業\\衣装 試験\\"',
			"C:\\Unity\\Unity.exe -projectpath D:/work/avatar",
			'"C:\\Unity\\Unity.exe" "-adb2" "-batchMode" "-noUpm" "-projectPath" "D:/work/avatar"',
			"",
		]),
	).toEqual([
		{ name: "", path: "" },
		{ name: "avatar", path: "D:/work/avatar" },
		{ name: "衣装 試験", path: "D:\\作業\\衣装 試験" },
	])
})

it("unitypackage の1件のみを取り出す", async () => {
	const dir = tempDir()
	const source = await unityPackage({ "Assets/S/a.png": "a", "Assets/S/b.png": "b" })
	const read = async () => stream(source)
	const { guid, meta } = await extractAsset(read, "Assets/S/b.png", join(dir, "b"))
	await packAsset(join(dir, "b"), join(dir, "out"), "Assets/S/b.png", guid, meta)
	const [asset, ...rest] = await extractAssets(createReadStream(join(dir, "out")), dir, "x")
	expect(rest).toEqual([])
	expect(asset).toMatchObject({ guid: guidOf("Assets/S/b.png"), pathname: "Assets/S/b.png" })
	expect([readFileSync(asset!.assetFile!, "utf8"), readFileSync(asset!.metaFile!, "utf8")]).toEqual(["b", meta])
	await expect(extractAsset(read, "Assets/none.png", join(dir, "n"))).rejects.toThrow()
	rmSync(dir, { recursive: true, force: true })
})

it("単体のファイルをプロジェクトに配置する", async () => {
	const dir = tempDir()
	const to = assetPath("衣装: A.", "本体~/.色/../a.png")
	expect(to).toBe("Assets/Avatance/衣装_ A/本体/色/a.png")
	expect(assetPath("x", "con.png")).toBe("Assets/Avatance/x/_con.png")
	const data = join(dir, "data")
	const body = join(dir, "body")
	writeFileSync(body, "1")
	await expect(placeAsset(dir, body, to, null, false, data)).rejects.toThrow()
	mkdirSync(join(dir, "Assets"))
	const meta = `fileFormatVersion: 2\nguid: ${guidOf("a")}\n`
	expect(await placeAsset(dir, body, to, meta, false, data)).toBe("added")
	expect(readFileSync(join(dir, `${to}.meta`), "utf8")).toBe(meta)
	expect(await placeAsset(dir, body, to, null, false, data)).toBe("same")
	writeFileSync(body, "2")
	expect(await placeAsset(dir, body, to, null, false, data)).toBe("differs")
	expect(readFileSync(join(dir, to), "utf8")).toBe("1")
	expect(await placeAsset(dir, body, to, "x", true, data)).toBe("replaced")
	expect([readFileSync(join(dir, to), "utf8"), readFileSync(join(dir, `${to}.meta`), "utf8")]).toEqual(["2", meta])
	const [saved] = readdirSync(join(data, "backups", "projects"))
	expect(readFileSync(join(data, "backups", "projects", saved!, to), "utf8")).toBe("1")
	rmSync(dir, { recursive: true, force: true })
})

it("複数の unitypackage を1つにまとめ、重複時は後のものを優先する", async () => {
	const dir = tempDir()
	const first = await unityPackage({ "Assets/A/a.png": "a1", "Assets/S/shared.mat": "old" })
	const second = await unityPackage({ "Assets/B/b.png": "b", "Assets/S/shared.mat": "new" })
	await mergePackages(
		[first, second].map((data) => (use) => use(stream(data))),
		join(dir, "out"),
	)
	const assets = await extractAssets(createReadStream(join(dir, "out")), dir, "x")
	expect(Object.fromEntries(assets.map((a) => [a.pathname, readFileSync(a.assetFile!, "utf8")]))).toEqual({
		"Assets/A/a.png": "a1",
		"Assets/B/b.png": "b",
		"Assets/S/shared.mat": "new",
	})
	rmSync(dir, { recursive: true, force: true })
})

it("ZIP 内の unitypackage も含めてまとめ、重複を報告する", async () => {
	const lib = new Library(tempDir())
	const direct = await lib.files.importStream(
		stream(await unityPackage({ "Assets/A/a.png": "a", "Assets/S": null, "Assets/S/shared.mat": "1" })),
		"A.unitypackage",
	)
	const archive = await lib.files.importStream(
		stream(
			await zip({
				"B/B.unitypackage": await unityPackage({
					"Assets/B/b.png": "b",
					"Assets/S": null,
					"Assets/S/shared.mat": "2",
				}),
			}),
		),
		"B.zip",
	)
	const bundler = new Bundler(lib)
	const items = [
		{ hash: direct.hash, path: "" },
		{ hash: archive.hash, path: "B/B.unitypackage" },
	]
	expect(await bundler.duplicates(items)).toEqual(["Assets/S/shared.mat"])
	expect(await bundler.duplicates(items.toReversed())).toEqual(["Assets/S/shared.mat"])
	const target = await bundler.build(items, "セット")
	expect(target.endsWith("セット.unitypackage")).toBe(true)
	const assets = await extractAssets(createReadStream(target), join(target, ".."), "x")
	expect(assets.map((a) => a.pathname).sort()).toEqual([
		"Assets/A/a.png",
		"Assets/B/b.png",
		"Assets/S",
		"Assets/S/shared.mat",
	])
	expect(readFileSync(assets.find((a) => a.pathname === "Assets/S/shared.mat")!.assetFile!, "utf8")).toBe("2")
	await expect(bundler.duplicates([{ hash: direct.hash, path: "none" }])).rejects.toThrow()
	lib.close()
})

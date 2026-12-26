import { rmSync } from "node:fs"
import { afterEach, beforeEach, expect, it } from "vitest"
import { Library } from "../server/lib/library"
import { stream, tempDir, unityPackage, zip } from "./fixtures"

let lib: Library
beforeEach(() => {
	lib = new Library(tempDir())
})
afterEach(() => {
	lib.close()
	rmSync(lib.dataDir, { recursive: true, force: true })
})

const pack = (name: string, extra: Record<string, string> = {}) =>
	unityPackage({ [`Assets/${name}/${name}.fbx`]: name, [`Assets/${name}/${name}.prefab`]: "prefab", ...extra })
const importFile = async (name: string, data: Buffer) => (await lib.files.importStream(stream(data), name)).hash
const draft = (hash: string, name: string, avatars: string[]) =>
	lib.releases.saveDraft({
		product: { name },
		label: "1.0.0",
		version: "1.0.0",
		avatars,
		files: [{ hash, kind: "unity" }],
	})
async function sell(name: string, avatars: string[], data?: Buffer) {
	const hash = await importFile(`${name}.unitypackage`, data ?? (await pack(name)))
	const release = draft(hash, name, avatars)
	await lib.releases.finalize(release)
	const { packageId } = lib.releases.get(release)
	return { releaseId: release, packageId, productId: lib.packages.get(packageId).productId, hash }
}
const avatarId = (name: string) => lib.avatars.list().find((a) => a.name === name)!.id
const room = (name = "モデルA") => lib.fittings.get(avatarId(name))

it("アバターと、そのアバターに対応する衣装を返す", async () => {
	const body = await sell("Body", ["モデルA"])
	lib.avatars.link("モデルA", body.productId)
	const coat = await sell(
		"Coat",
		["モデルA"],
		await pack("Coat", { "Assets/Coat/Red.prefab": "larger prefab", "Assets/Coat/c.mat": "m" }),
	)
	await sell("Other", ["モデルB"])
	await sell("Texture", ["モデルA"], await unityPackage({ "Assets/T/a.png": "a", "Assets/T/a.prefab": "p" }))
	const trashed = await sell("Trash", ["モデルA"])
	lib.run("UPDATE products SET deleted_at = 'x' WHERE id = ?", trashed.productId)
	draft(await importFile("Draft.unitypackage", await pack("Draft")), "Draft", ["モデルA"])

	expect(await room()).toEqual({
		avatar: {
			productId: body.productId,
			prefabs: [{ releaseId: body.releaseId, hash: body.hash, package: "", path: "Assets/Body/Body.prefab" }],
		},
		items: [
			{
				productId: coat.productId,
				prefabs: [
					{ releaseId: coat.releaseId, hash: coat.hash, package: "", path: "Assets/Coat/Red.prefab" },
					{ releaseId: coat.releaseId, hash: coat.hash, package: "", path: "Assets/Coat/Coat.prefab" },
				],
			},
		],
	})
	await expect(lib.fittings.get("ない")).rejects.toThrow("見つかりません")
})

it("最新のリリースのみを対象とし、zip の中の unitypackage も扱う", async () => {
	const old = await sell("Coat", ["モデルA"])
	const data = await zip({ "in/new.unitypackage": await pack("New"), "in/unused.unitypackage": await pack("Unused") })
	const hash = await importFile("new.zip", data)
	const release = lib.releases.saveDraft({
		productId: old.productId,
		packageId: old.packageId,
		avatars: ["モデルA"],
		label: "1.10.0",
		version: "1.10.0",
		files: [{ hash, kind: "unity", entries: ["in/new.unitypackage"] }],
	})
	await lib.releases.finalize(release)
	const { avatar, items } = await room()
	expect(avatar).toBeNull()
	expect(items.map((item) => item.prefabs)).toEqual([
		[{ releaseId: release, hash, package: "in/new.unitypackage", path: "Assets/New/New.prefab" }],
	])
})

it("配布インデックスに移行した商品は、配布インデックスのファイルを優先する", async () => {
	const old = await sell("Body", ["モデルA"])
	const next = await sell("Next", [])
	const id = lib.products.create({ name: "移行先" })
	lib.run("UPDATE products SET kind = 'indexed' WHERE id = ?", id)
	lib.run(
		"INSERT INTO indexes (package_id, product_id, url, public_key, name, author) VALUES ('com.shop.a', ?, 'https://a', 'k', 'a', 'a')",
		id,
	)
	lib.run("UPDATE packages SET migrated_to = ? WHERE product_id = ?", id, old.productId)
	lib.avatars.link("モデルA", old.productId)
	expect((await room()).avatar).toMatchObject({ productId: id, prefabs: [{ releaseId: null, hash: old.hash }] })
	lib.run(
		"INSERT INTO index_releases (package_id, version, manifest, files) VALUES ('com.shop.a', '2.0.0', '{}', ?)",
		JSON.stringify([{ sha256: next.hash }]),
	)
	expect((await room()).avatar).toMatchObject({ productId: id, prefabs: [{ releaseId: "2.0.0", hash: next.hash }] })
})

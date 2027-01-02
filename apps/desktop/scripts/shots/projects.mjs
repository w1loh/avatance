import { mkdirSync, writeFileSync } from "node:fs"
import { dirname, join } from "node:path"
import { assets, guidOf } from "./model.mjs"
import { worldFiles } from "./world.mjs"

const write = (path, body) => {
	mkdirSync(dirname(path), { recursive: true })
	writeFileSync(path, body)
}

export function makeProjects(root, alcomDir, colors, locked = {}) {
	const dir = (name) => join(root, "unity", name)
	const put = (name, path, body) => {
		const file = join(dir(name), path)
		write(file, body)
		write(file + ".meta", `fileFormatVersion: 2\nguid: ${guidOf(path)}\n`)
	}
	const install = (name, product, version, edited) => {
		for (const [path, body] of Object.entries(assets(product, version, colors[product])))
			put(name, path, edited && path.endsWith("Main.mat") ? body + "# edit\n" : body)
	}
	const base = (name, extra = {}, sdk = "avatars") => {
		write(join(dir(name), "ProjectSettings/ProjectVersion.txt"), "m_EditorVersion: 2022.3.22f1\n")
		const all = {
			[`com.vrchat.${sdk}`]: [`VRChat SDK - ${sdk === "avatars" ? "Avatars" : "Worlds"}`, "3.10.1"],
			"com.vrchat.base": ["VRChat SDK - Base", "3.10.1"],
			"jp.lilxyzw.liltoon": ["lilToon", "2.3.0"],
			...extra,
		}
		write(
			join(dir(name), "Packages/vpm-manifest.json"),
			JSON.stringify({
				locked: Object.fromEntries(Object.entries(all).map(([k, [, v]]) => [k, { version: v }])),
			}),
		)
		for (const [k, [displayName]] of Object.entries(all))
			write(join(dir(name), "Packages", k, "package.json"), JSON.stringify({ displayName }))
	}
	const a = "アバターA 学生服"
	base(a, locked)
	install(a, "アバターA", "1.2", true)
	install(a, "セーラー服セット", "1.1", true)
	install(a, "猫耳ヘッドホン", "1.2")
	install(a, "編み上げブーツ", "1.1", true)
	const ref = (path) =>
		`%YAML 1.1\n--- !u!1001 &1\nm_SourcePrefab: {fileID: 100100000, guid: ${guidOf(path)}, type: 3}\n`
	put(a, "Assets/自作/シーン.unity", ref("Assets/編み上げブーツ/Prefab/編み上げブーツ.prefab"))
	put(a, "Assets/自作/調整.mat", ref("Assets/編み上げブーツ/Material/Main.mat"))
	write(join(dir(a), "Assets/Avatance/肌テクスチャ/Texture/Main.psd"), "x")
	base("アバターA 普段着")
	install("アバターA 普段着", "アバターA", "1.0")
	install("アバターA 普段着", "ロングコート", "1.0.2")
	base("アバターB 夏祭り")
	install("アバターB 夏祭り", "アバターB", "1.0.5")
	install("アバターB 夏祭り", "夏祭りの浴衣", "1.0", true)
	base("撮影用ワールド", {}, "worlds")
	install("撮影用ワールド", "天体観測の部屋", "1.0")
	for (const name of ["天体観測の部屋", "試作"])
		for (const [path, body] of Object.entries(worldFiles(name))) put("撮影用ワールド", path, body)
	write(
		join(alcomDir, "settings.json"),
		JSON.stringify({
			userProjects: ["アバターA 学生服", "アバターA 普段着", "アバターB 夏祭り", "撮影用ワールド"].map(dir),
		}),
	)
}

import { existsSync, readFileSync } from "node:fs"
import { homedir } from "node:os"
import { join } from "node:path"

const HASH = "eedd44f313915ebec25be135aa33c0844433b257324f0f07999a202914560518"
const BLOB = join(process.env.LOCALAPPDATA || homedir(), "Avatance", "blobs", HASH.slice(0, 2), HASH)
const TREE = ["Akane_ver.1.0.unitypackage", "Assets", "minto_akayama", "AVATAR", "EX04_Akane", "Akane ver.1.0"]
const PREFAB = "PC_Akane.prefab"

export default async function akane({ b, call, up, crop, press, only }) {
	if (only.length && !only.some((name) => ["files-model", "files-motion"].includes(name))) return
	if (!existsSync(BLOB)) {
		console.error("茜犬（https://booth.pm/ja/items/8861598）がないため、モデルの画像を撮影しませんでした。")
		return
	}
	const name = "茜犬"
	const { hash } = await up("akane_ver1.0.zip", readFileSync(BLOB))
	const { id } = await call("/releases", {
		product: { name, shop: "山野重工赤山派閥独立支部", url: "https://booth.pm/ja/items/8861598" },
		label: "ver1.0",
		version: "1.0.0",
		avatars: [],
		files: [{ hash, kind: "unity" }],
	})
	await call(`/releases/${id}/finalize`, { allowUnbuilt: true })
	await b.click("すべての商品", "button.justify-between")
	await b.sleep(1500)
	await b.run(
		`[...document.querySelectorAll(".cards li")].find((e) => e.querySelector(".name").textContent === "${name}").querySelector("button").click()`,
	)
	await b.sleep(800)
	await b.tab("バージョン")
	await b.sleep(600)
	await b.click("ファイル構成")
	await b.sleep(1500)
	for (const folder of TREE) {
		await b.run(
			`[...document.querySelectorAll('[role=treeitem][aria-expanded=false]')].find(e => e.textContent.trim().startsWith(${JSON.stringify(folder)}))?.dispatchEvent(new MouseEvent('dblclick', { bubbles: true }))`,
		)
		await b.sleep(1800)
	}
	await b.run(
		`[...document.querySelectorAll('[role=treeitem]')].find(e => e.textContent.trim().startsWith(${JSON.stringify(PREFAB)})).click()`,
	)
	for (
		let i = 0;
		i < 80 && !(await b.run(`!!document.querySelector('.motion') && !document.querySelector('.foot .loading')`));
		i++
	)
		await b.sleep(250)
	await crop("files-model", ".modal")
	await press(".preview-head button::最大化")
	await press(".motion [role=combobox]")
	await press("[role=option]::手を振る")
	await b.sleep(900)
	await crop("files-motion", ".modal", { rings: [".motion .file-button"] })
}

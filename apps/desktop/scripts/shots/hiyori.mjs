import { existsSync, readFileSync } from "node:fs"
import { homedir } from "node:os"
import { join } from "node:path"

const HASH = "9d5610134b8b4330354262f803db81f7eb1160f2568992fa2922cf61ae6549be"
const BLOB = join(process.env.LOCALAPPDATA || homedir(), "Avatance", "blobs", HASH.slice(0, 2), HASH)
const TREE = ["MizunashiHiyori_20240922.unitypackage", "Assets", "Henge", "MizunashiHiyori_202409"]
const PREFAB = "mizunashi2024_ClimbWear.prefab"

export default async function hiyori({ b, call, up, crop, press, only }) {
	if (only.length && !only.some((name) => ["files-model", "files-motion"].includes(name))) return
	if (!existsSync(BLOB)) {
		console.error("水無ひより（https://booth.pm/ja/items/6120660）がないため、モデルの画像を撮影しませんでした。")
		return
	}
	const name = "水無ひより"
	const { hash } = await up("Henge_MizunashiHiyori_20240922.zip", readFileSync(BLOB))
	const { id } = await call("/releases", {
		product: { name, shop: "HENGE", url: "https://booth.pm/ja/items/6120660" },
		label: "20240922",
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
	await press("[role=option]::腰に手を当てる")
	await crop("files-motion", ".modal", { rings: [".motion .file-button"] })
}

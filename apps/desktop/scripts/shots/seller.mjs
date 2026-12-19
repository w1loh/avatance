import { cpSync, mkdirSync } from "node:fs"
import { join } from "node:path"
import { DatabaseSync } from "node:sqlite"

export default async ({ b, O, root, dataDir, call, up, mk, shot, crop, draw, icons }) => {
	const out = join(root, "out")
	mkdirSync(out, { recursive: true })
	const get = async (path) => (await fetch(O + "/api" + path)).json()
	await call("/seller", {
		name: "ショップG",
		author: "作者G",
		prefix: "com.example.shop-g",
		url: "https://example.github.io/shop/",
		output: out,
	})
	const key = (await call("/seller/keys", { name: "ショップ鍵" })).id
	await call(`/seller/keys/${key}/backup`, { passphrase: "correct horse battery" })
	const joint = (await call("/seller/keys", { name: "共同制作の鍵" })).id
	await call(`/seller/keys/${joint}/backup`, { passphrase: "correct horse battery" })
	const item = async (name, slug, list) => {
		const { id } = await call("/seller/items", { name, slug, category: "衣装", tags: ["冬服"] })
		const ids = []
		for (const [n, s] of list)
			ids.push(
				(await call(`/seller/items/${id}/variants`, { name: n, slug: s, avatars: ["アバターA", "アバターB"] }))
					.id,
			)
		return [id, ...ids]
	}
	const [dress, standard, full] = await item("星空のワンピース", "starry-dress", [
		["通常版", "standard"],
		["フルセット版", "full"],
	])
	const [boots, plain] = await item("月のブーツ", "moon-boots", [["通常版", "standard"]])
	await call("/seller/items/" + boots, { keyId: joint }, "PATCH")
	for (const [id, icon, bg, fg] of [
		[dress, "sparkles", "#bcc6e0", "#3f4f86"],
		[boots, "footprints", "#d2c7be", "#5f4a3c"],
	]) {
		const png = await draw(icons[icon].body, bg, fg)
		const thumbnail = await b.run(`new Promise(done => {
			const i = new Image()
			i.onload = () => { const c = document.createElement('canvas'); c.width = c.height = 500; c.getContext('2d').drawImage(i, 0, 0, 500, 500); done(c.toDataURL('image/webp', .9)) }
			i.src = ${JSON.stringify(png)}
		})`)
		await call("/seller/items/" + id, { thumbnail }, "PATCH")
	}
	let n = 100
	const add = async (variant, version, files, description = "") => {
		const rows = []
		for (const [name, linked] of files) {
			const data = await mk(name.replace(/_v.*|\.zip/g, "").replace("星空の", ""), version)
			rows.push({
				sha256: (await up(name, data)).hash,
				url: linked ? `https://manage.booth.pm/items/5000001/downloadables/${++n}` : "",
			})
		}
		await call(`/seller/variants/${variant}/versions`, { version, description, files: rows })
		for (let i = 0; i < 40; i++) {
			await b.sleep(250)
			if (!JSON.stringify(await get("/seller")).includes('"checking":true')) break
		}
	}
	await add(standard, "1.0.0", [["星空のワンピース_v1.0.0.zip", 1]], "初回のリリースです。")
	await add(plain, "1.0.0", [["月のブーツ_v1.0.0.zip", 1]])
	await call("/seller/export", {})
	cpSync(out, join(root, "live"), { recursive: true })
	await add(
		standard,
		"1.1.0",
		[
			["星空のワンピース_v1.1.0.zip", 1],
			["星空のワンピース_Materials.zip", 1],
		],
		"袖の長さの調整を追加しました。",
	)
	await add(full, "1.0.0", [["星空のワンピース_フルセット_v1.0.0.zip", 0]])
	const card = await call(`/seller/variants/${standard}/card`)
	await call("/seller/variants/" + plain + "/card")
	await fetch(O + "/api/offers?name=" + encodeURIComponent(card.name), {
		method: "POST",
		body: Buffer.from(card.data, "base64"),
	})
	const db = new DatabaseSync(join(dataDir, "library.sqlite"))
	db.exec("PRAGMA busy_timeout = 5000")
	db.exec("UPDATE offers SET item_id = '5000001', item_name = '星空のワンピース', shop = 'ショップG'")
	db.close()
	await b.goto(O + "/")
	await b.click("配布インデックス")
	await b.click("内容を確認")
	await b.sleep(900)
	await crop("offer", ".modal")
	await b.run(`document.querySelector('.modal [data-slot=close]').click()`)
	await b.sleep(300)
	const mask = () =>
		b.run(`(() => {
			document.querySelectorAll('.page .note').forEach(e => { for (const t of e.childNodes) if (/[A-Z]:\\\\/.test(t.textContent)) t.textContent = '出力先: D:\\\\shop-index' })
			document.querySelectorAll('.page input').forEach(e => { if (/^[A-Z]:\\\\/.test(e.value)) e.value = 'D:\\\\shop-index' })
		})()`)
	await b.click("販売者")
	await b.sleep(500)
	await b.run(`document.querySelector('.seller-list tbody tr').click()`)
	await b.sleep(600)
	await mask()
	await shot("seller")
	await b.run(`document.querySelector('.placement').scrollIntoView({ block: 'center' })`)
	await crop("seller-placement", ".placement", { pad: 12 })
	await b.tab("ショップ設定")
	await b.sleep(400)
	await mask()
	await crop("seller-keys", ".prefs", { pad: 18, py: -5, h: 462 })
}

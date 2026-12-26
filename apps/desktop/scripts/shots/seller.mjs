import { cpSync, mkdirSync, rmSync } from "node:fs"
import { join } from "node:path"
import { DatabaseSync } from "node:sqlite"
import { pathToFileURL } from "node:url"

const PASSPHRASE = "correct horse battery"
const PROFILE = { name: "ショップG", author: "作者G", prefix: "com.example.shop-g" }

const helpers = (ctx) => {
	const { b, O, root, call, up, mk } = ctx
	const out = join(root, "out")
	const folder = join(root, "live/example.github.io/shop")
	mkdirSync(out, { recursive: true })
	const get = async (path) => (await fetch(O + "/api" + path)).json()
	const publish = () => cpSync(out, folder, { recursive: true })
	const close = async () => {
		await b.run(`document.querySelector('.modal [data-slot=close]')?.click()`)
		await b.sleep(400)
	}
	const mask = () =>
		b.run(`(() => {
			document.querySelectorAll('.page .note').forEach(e => { for (const t of e.childNodes) if (/[A-Z]:\\\\/.test(t.textContent)) t.textContent = '出力先: D:\\\\shop-index' })
			document.querySelectorAll('.page input').forEach(e => { if (/^[A-Z]:\\\\/.test(e.value)) e.value = 'D:\\\\shop-index' })
		})()`)
	const fill = (label, n, text) =>
		b.run(`(() => {
			let field = [...document.querySelectorAll('.modal label')].filter(e => e.textContent.trim().startsWith(${JSON.stringify(label)}))[${n}]
			while (!field.querySelector('input')) field = field.parentElement
			const input = field.querySelector('input')
			Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(input, ${JSON.stringify(text)})
			input.dispatchEvent(new Event('input', { bubbles: true }))
		})()`)
	const visit = async (tab) => {
		await b.goto(O + "/")
		await b.click("販売者", "button.justify-between")
		await b.sleep(500)
		if (tab) await b.tab(tab)
		await b.sleep(400)
		await mask()
	}
	const exportAll = async () => {
		await b.click("すべて書き出す")
		await b.sleep(2000)
	}
	const verify = async () => {
		await b.click("公開を確認", ".modal button")
		await b.sleep(1500)
	}
	const openDress = async () => {
		await visit("商品管理")
		await b.run(`document.querySelector('.seller-list tbody tr').click()`)
		await b.sleep(600)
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
		const { id } = await call(`/seller/variants/${variant}/versions`, { version, description, files: rows })
		for (let i = 0; i < 40; i++) {
			await b.sleep(250)
			if (!JSON.stringify(await get("/seller")).includes('"checking":true')) break
		}
		return id
	}
	const receive = async (variant) => {
		const card = await call(`/seller/variants/${variant}/card`)
		await fetch(O + "/api/offers?name=" + encodeURIComponent(card.name), {
			method: "POST",
			body: Buffer.from(card.data, "base64"),
		})
	}
	const review = async () => {
		await b.goto(O + "/")
		await b.click("配布インデックス", "button.justify-between")
		await b.click("内容を確認")
		await b.sleep(1200)
	}
	return {
		...ctx,
		out,
		folder,
		publish,
		close,
		mask,
		fill,
		visit,
		exportAll,
		verify,
		openDress,
		add,
		receive,
		review,
	}
}

async function shopSettings({ b, O, call, crop, size, maskFolder, out, close, visit }) {
	await call("/settings", { seller: true })
	await b.goto(O + "/")
	await b.click("設定", "button.justify-between")
	await b.tab("一般")
	await b.sleep(400)
	await maskFolder()
	await crop("seller-enable", ".pref", { pad: 16, rings: [".pref label::販売者の機能を使用"] })
	await call("/seller", { ...PROFILE, url: "https://example.github.io/shop/", output: out })
	const key = (await call("/seller/keys", { name: "ショップ鍵" })).id
	await visit("ショップ設定")
	await crop("seller-shop", "#seller-profile", { pad: 16 })
	await size(1160)
	await crop("seller-publishing", "#seller-publishing", { pad: 16 })
	await size(800)
	await crop("seller-key", "#seller-keys", { pad: 16, rings: ["#seller-keys td button::バックアップ"] })
	await b.click("バックアップ", "#seller-keys td button")
	await b.sleep(500)
	await crop("seller-backup", ".modal")
	await close()
	await call(`/seller/keys/${key}/backup`, { passphrase: PASSPHRASE })
	return key
}

async function createItems({ b, call, crop, draw, close, fill, visit }) {
	await visit("商品管理")
	await b.click("商品を追加")
	await b.sleep(500)
	await fill("商品名", 0, "星空のワンピース")
	await fill("英語表記", 0, "starry-dress")
	await fill("英語表記", 1, "standard")
	await crop("seller-create", ".modal")
	await close()
	const joint = (await call("/seller/keys", { name: "共同制作の鍵" })).id
	await call(`/seller/keys/${joint}/backup`, { passphrase: PASSPHRASE })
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
		const thumbnail = await draw(icon, bg, fg, 500, "image/webp")
		await call("/seller/items/" + id, { thumbnail }, "PATCH")
	}
	return { standard, full, plain }
}

async function draftVersion({ call, crop, size, openDress, add }, { standard }) {
	const unlinked = await add(
		standard,
		"1.0.0",
		[
			["星空のワンピース_v1.0.0.zip", 1],
			["星空のワンピース_Materials.zip", 0],
		],
		"初回のリリースです。",
	)
	await size(1160)
	await openDress()
	await crop("seller-draft", ".panel", {
		h: 975,
		rings: [".panel .seller-files li:nth-child(2) input"],
	})
	await size(800)
	await call(`/seller/versions/${unlinked}`, undefined, "DELETE")
}

async function publishVersions(
	{ b, call, shot, crop, save, out, publish, close, mask, visit, exportAll, verify, openDress, add },
	{ standard, full, plain },
) {
	await add(standard, "1.0.0", [["星空のワンピース_v1.0.0.zip", 1]], "初回のリリースです。")
	await add(plain, "1.0.0", [["月のブーツ_v1.0.0.zip", 1]])
	await visit("商品管理")
	await exportAll()
	await crop("seller-exported", ".modal")
	await verify()
	await crop("seller-unpublished", ".modal")
	publish()
	await verify()
	await crop("seller-published", ".modal")
	await close()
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
	await openDress()
	await mask()
	await shot("seller")
	await b.run(`document.querySelector('.placement').scrollIntoView({ block: 'center' })`)
	await crop("seller-placement", ".placement", { pad: 12 })
	await b.tab("ショップ設定")
	await b.sleep(400)
	await mask()
	await crop("seller-keys", ".prefs", { pad: 18, py: -5, h: 462 })

	await call("/seller/export", {})
	publish()
	await b.goto(pathToFileURL(join(out, "index.html")).href)
	await save("public-page", { x: 190, y: 0, width: 900, height: 620 })
}

async function receiveOffer({ b, dataDir, call, crop, close, receive, review }, { standard, plain }) {
	await call(`/seller/variants/${plain}/card`)
	await receive(standard)
	const db = new DatabaseSync(join(dataDir, "library.sqlite"))
	db.exec("PRAGMA busy_timeout = 5000")
	db.exec("UPDATE offers SET item_id = '5000001', item_name = '星空のワンピース', shop = 'ショップG'")
	db.close()
	await review()
	await crop("offer", ".modal")
	await b.click("登録", ".modal button")
	await b.sleep(1500)
	await close()
	await b.tab("バージョン")
	await b.sleep(500)
	await crop("index-versions", ".panel", { h: 310 })
	await b.run(`document.querySelector('.panel > header button').click()`)
}

async function brokenIndex({ b, crop, folder }) {
	cpSync(join(folder, "moon-boots/standard/index.json"), join(folder, "starry-dress/standard/index.json"))
	await b.click("配布インデックス", "button.justify-between")
	await b.click("更新を確認")
	await b.sleep(1500)
	await crop("index-error", "main", { h: 250 })
}

async function replaceKey({ call, crop, folder, publish, close, receive, review }, { standard }, key) {
	const renewed = (await call(`/seller/keys/${key}/replace`, { name: "ショップ鍵（新）" })).id
	await call(`/seller/keys/${renewed}/backup`, { passphrase: PASSPHRASE })
	await call("/seller/export", {})
	rmSync(folder, { recursive: true })
	publish()
	await receive(standard)
	await review()
	await crop("offer-rekeyed", ".modal")
	await close()
}

async function moveShop({ call, crop, out, close, visit, exportAll }) {
	await call("/seller", { ...PROFILE, url: "https://example.com/shop/", output: out })
	await visit("商品管理")
	await exportAll()
	await crop("seller-moved", ".modal")
	await close()
}

export default async (ctx) => {
	const kit = helpers(ctx)
	const key = await shopSettings(kit)
	const variants = await createItems(kit)
	await draftVersion(kit, variants)
	await publishVersions(kit, variants)
	await receiveOffer(kit, variants)
	await brokenIndex(kit)
	await replaceKey(kit, variants, key)
	await moveShop(kit)
}

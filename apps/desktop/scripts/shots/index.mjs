import { spawn } from "node:child_process"
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs"
import { homedir, tmpdir, userInfo } from "node:os"
import { join } from "node:path"
import { buffer } from "node:stream/consumers"
import { fileURLToPath } from "node:url"
import { gzipSync } from "node:zlib"
import { pack } from "tar-stream"
import { ZipFile } from "yazl"
import akane from "./akane.mjs"
import { browser, sleep } from "./browser.mjs"
import { showCredits, worldCredits } from "./credits.mjs"
import { vn3Pdf } from "./license.mjs"
import { assets, guidOf } from "./model.mjs"
import { makeProjects } from "./projects.mjs"
import seller from "./seller.mjs"

const app = fileURLToPath(new URL("../..", import.meta.url))
const shotsDir = join(app, "../../site/docs/public/shots")
const sizesFile = join(app, "../../site/docs/.vitepress/theme/shots.json")
const only = process.argv.slice(2).filter((a) => !a.startsWith("--"))
const dry = process.argv.includes("--dry")
const PORT = 47698
const O = `http://127.0.0.1:${PORT}`

if (!existsSync(join(app, ".output/server/index.mjs"))) {
	console.error("先に pnpm --filter @avatance/desktop build を実行してください。")
	process.exit(1)
}
const root = mkdtempSync(join(tmpdir(), "avatance-shots-"))
const dataDir = join(root, "data")
const alcomDir = join(root, "alcom")
for (const d of [dataDir, alcomDir, join(root, "downloads")]) mkdirSync(d, { recursive: true })
const server = spawn(
	process.execPath,
	["--preload", join(app, "scripts/shots/hosting.mjs"), ".output/server/index.mjs"],
	{
		cwd: app,
		stdio: "ignore",
		env: {
			...process.env,
			NITRO_PORT: String(PORT),
			NITRO_HOST: "127.0.0.1",
			AVATANCE_DATA_DIR: dataDir,
			AVATANCE_ALCOM_DIR: alcomDir,
			AVATANCE_DOWNLOADS_DIR: join(root, "downloads"),
			AVATANCE_EXTENSION_DIR: "C:\\Users\\user\\AppData\\Local\\Avatance\\extension",
			AVATANCE_NO_OPEN: "1",
			SHOTS_LIVE: join(root, "live"),
			AVATANCE_UI_TOKEN: undefined,
			AVATANCE_OPEN_UI: "1",
		},
	},
)
for (let i = 0; i < 60; i++) {
	await sleep(250)
	if (
		await fetch(O + "/api/state").then(
			(r) => r.ok,
			() => false,
		)
	)
		break
}

async function unityPackage(files) {
	const tar = pack()
	for (const [path, body] of Object.entries(files)) {
		const guid = guidOf(path)
		tar.entry({ name: `${guid}/asset` }, body)
		tar.entry({ name: `${guid}/asset.meta` }, `fileFormatVersion: 2\nguid: ${guid}\n`)
		tar.entry({ name: `${guid}/pathname` }, `${path}\n00`)
	}
	tar.finalize()
	return gzipSync(await buffer(tar))
}
async function zip(files) {
	const out = new ZipFile()
	for (const [name, body] of Object.entries(files)) out.addBuffer(Buffer.from(body), name)
	out.end()
	return buffer(out.outputStream)
}

const icons = JSON.parse(readFileSync(join(app, "node_modules/@iconify-json/lucide/icons.json"))).icons
const call = async (path, body, method = "POST") => {
	const r = await fetch(O + "/api" + path, {
		method,
		body: JSON.stringify(body),
		headers: { "content-type": "application/json" },
	})
	const json = await r.json().catch(() => null)
	if (!r.ok) console.error(path, json)
	return json
}
const up = async (name, data) =>
	(await fetch(`${O}/api/files?name=${encodeURIComponent(name)}`, { method: "POST", body: data })).json()
const LICENSED = { 夏祭りの浴衣: ["zip", "ショップB"], 魔法の杖: ["package", "ショップE"] }
const mk = async (n, v, script) => {
	const [place, shop] = LICENSED[n] ?? []
	const terms = place && { [`${place === "zip" ? n : `Assets/${n}`}/利用規約.pdf`]: vn3Pdf(n, shop) }
	return zip({
		[`${n}/${n}.unitypackage`]: await unityPackage({
			...assets(n, v, colors[n]),
			...(script ? { "Assets/Tool/Editor/Setup.cs": "x" } : {}),
			...(place === "package" ? terms : {}),
		}),
		...(place === "zip" ? terms : {}),
		[`${n}/Texture/Main.psd`]: "psd" + n,
		[`${n}/はじめにお読みください.txt`]: `${n}\n\n導入方法\n1. Unity でプロジェクトを開きます。\n2. Prefab をシーンに配置します。\n\n利用規約\n・個人での使用を許可します。\n・再配布は禁止します。\n`,
	})
}

const A = "アバターA"
const B = "アバターB"
const C = "アバターC"
const PRODUCTS = [
	["アバターA", "ショップA", [], ["1.0", "1.2"], 0, "user-round", "#d7c3cf", "#7b5069"],
	["セーラー服セット", "ショップB", [A, B], ["1.0", "1.1", "2.0"], 1, "shirt", "#bccbdc", "#3f5f84"],
	["ロングコート", "ショップC", [A], ["1.0.2"], 1, "shirt", "#cdc4b4", "#6b5a3c"],
	["ツインテール", "ショップD", [A, B, C], ["1.3"], 2, "scissors", "#e0c9bd", "#8a5540"],
	["丸眼鏡", "ショップB", [A, B, C], ["1.0"], 3, "glasses", "#c6d3c3", "#476048"],
	["編み上げブーツ", "ショップC", [A, C], ["1.1"], 4, "footprints", "#d2c7be", "#5f4a3c"],
	["魔法の杖", "ショップE", ["汎用"], ["2.1"], 5, "wand-sparkles", "#cbc5df", "#584a86"],
	["肌テクスチャ", "ショップA", [A], ["1.0"], 6, "palette", "#e3d3bb", "#8b6630"],
	["アバターB", "ショップD", [], ["1.0.5"], 0, "user-round", "#bfd5d6", "#3b6b6e"],
	["猫耳ヘッドホン", "ショップE", [A, B], ["1.2"], 3, "headphones", "#d9c0c0", "#8a4444"],
	["夏祭りの浴衣", "ショップB", [B, C], ["1.0", "1.1"], 1, "shirt", "#c0cfe0", "#385a86"],
	["天体観測の部屋", "ショップF", [], ["1.0"], 9, "moon-star", "#b9bfd2", "#3c4670"],
	["ショートボブ", "ショップD", [B], ["1.0"], 2, "scissors", "#d5d0b8", "#6f6a35"],
	["座りポーズ集", "ショップF", ["汎用"], ["3.0"], 8, "person-standing", "#cfd6c6", "#55663f"],
	["革の肩掛け鞄", "ショップC", [A, B, C], ["1.4"], 3, "shopping-bag", "#d8c6ae", "#7a5527"],
]

const colors = Object.fromEntries(PRODUCTS.map((p) => [p[0], p.at(-1)]))

const privateTerms = [root, tmpdir(), homedir(), join(app, "../.."), userInfo().username]
	.filter((t) => t.length >= 3)
	.map((t) => t.replace(/[\\/]+$/, ""))
	.flatMap((t) => [t, t.replaceAll("\\", "/")])
	.map((t) => t.toLowerCase())
const skipped = []
const sizes = {}
const b = await browser()
const theme = async (t) => {
	await b.send("Emulation.setEmulatedMedia", { features: [{ name: "prefers-color-scheme", value: t }] })
	await b.run(`document.documentElement.className = '${t}'`)
	await b.sleep(250)
}
const size = (height) =>
	b.send("Emulation.setDeviceMetricsOverride", { width: 1280, height, deviceScaleFactor: 2, mobile: false })
const quiet = async () => {
	for (let i = 0; i < 30 && (await b.run(`!!document.querySelector('[data-slot=viewport] li')`)); i++)
		await b.sleep(200)
}
const save = async (name, clip) => {
	if (only.length && !only.includes(name)) return
	const text = await b.run(
		`(document.body.innerText + [...document.querySelectorAll('input')].map(e => e.value).join()).toLowerCase()`,
	)
	if (privateTerms.some((t) => text.includes(t))) {
		console.error(`${name}: 画面に手元の環境の情報が表示されているため、保存しませんでした。`)
		skipped.push(name)
		return
	}
	if (dry) return
	await b.sleep(200)
	for (const t of ["light", "dark"]) {
		await theme(t)
		const r = await b.send("Page.captureScreenshot", {
			format: "webp",
			quality: 84,
			...(clip ? { clip: { ...clip, scale: 1 } } : {}),
		})
		writeFileSync(join(shotsDir, `${name}-${t}.webp`), Buffer.from(r.result.data, "base64"))
	}
	sizes[name] = clip ? [Math.round(clip.width), Math.round(clip.height)] : [1280, 800]
}
const away = () => b.send("Input.dispatchMouseEvent", { type: "mouseMoved", x: 2, y: 2 })
const shot = async (name) => {
	await away()
	await quiet()
	await b.sleep(1100)
	await save(name)
}
const drag = async (type) => {
	await b.run(
		`(() => { const data = new DataTransfer(); data.items.add(new File(["x"], "ロングコート_v1.2.zip")); document.querySelector(".window").dispatchEvent(new DragEvent("${type}", { dataTransfer: data, bubbles: true })) })()`,
	)
	await b.sleep(400)
}
const fromExtension = async (name, data, product) => {
	const headers = {
		origin: "chrome-extension://jpjpniionkjdeadbdiopgjabmdmodncf",
		"content-type": "application/json",
		"x-avatance-protocol": "1",
	}
	const post = async (path, body, token) => {
		const r = await fetch(O + path, {
			method: "POST",
			headers: token ? { ...headers, authorization: `Bearer ${token}` } : headers,
			body: JSON.stringify(body),
		})
		if (!r.ok) throw new Error(`${path}: ${r.status} ${await r.text()}`)
		return r.json()
	}
	const { code } = await call("/pair")
	const { token } = await post("/ext/pair", { code })
	const path = join(root, "downloads", name)
	writeFileSync(path, data)
	await post("/ext/download", { fileId: "9876543", path, product }, token)
}
const FIND = `(q => { const [sel, text] = q.split('::'); return [...document.querySelectorAll(sel)].find(e => !text || e.textContent.trim().startsWith(text)) })`
const ring = async (...qs) => {
	await b.run(`(() => {
		document.querySelectorAll('.shot-mark').forEach(e => e.remove())
		for (const q of ${JSON.stringify(qs)}) {
			const e = ${FIND}(q)
			if (!e) { console.error('ring ' + q); continue }
			const r = e.getBoundingClientRect()
			const d = document.createElement('div')
			d.className = 'shot-mark'
			d.style.cssText = 'position:fixed;z-index:99;pointer-events:none;border:2.5px solid #e5533d;border-radius:7px;left:' + (r.left - 5) + 'px;top:' + (r.top - 5) + 'px;width:' + (r.width + 10) + 'px;height:' + (r.height + 10) + 'px'
			document.body.append(d)
		}
	})()`)
}
const crop = async (name, q, { pad = 0, py = 0, h, w, rings = [] } = {}) => {
	await away()
	await quiet()
	await b.sleep(700)
	await ring(...rings)
	const r = await b.run(
		`(() => { const r = ${FIND}(${JSON.stringify(q)}).getBoundingClientRect(); return [r.x, r.y, r.width, r.height, innerHeight] })()`,
	)
	const x = Math.max(0, r[0] - pad)
	const y = Math.max(0, r[1] - py)
	await save(name, {
		x,
		y,
		width: Math.min(1280 - x, w ?? r[2] + pad * 2),
		height: Math.min(r[4] - y, (h ?? r[3]) + py * 2),
	})
	await ring()
}
const maskFolder = () =>
	b.run(
		`document.querySelectorAll('.pref .note').forEach(e => { if (/[A-Z]:/.test(e.textContent)) e.textContent = 'C:\\\\Users\\\\user\\\\AppData\\\\Local\\\\Avatance' })`,
	)
const esc = async () => {
	for (const type of ["keyDown", "keyUp"])
		await b.send("Input.dispatchKeyEvent", { type, key: "Escape", code: "Escape", windowsVirtualKeyCode: 27 })
	await b.sleep(400)
}
const tap = async (element) => {
	const [x, y] = await b.run(
		`(e => { e.scrollIntoView({ block: "nearest", inline: "nearest" }); const r = e.getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2] })(${element})`,
	)
	await b.mouse(x, y)
	await b.sleep(500)
}
const press = (q) => tap(`${FIND}(${JSON.stringify(q)})`)
const point = async (q) =>
	b.run(
		`(e => { e.scrollIntoView({ block: "nearest" }); const r = e.getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2] })(${FIND}(${JSON.stringify(q)}))`,
	)
const context = async (q) => {
	const [x, y] = await point(q)
	for (const type of ["mousePressed", "mouseReleased"])
		await b.send("Input.dispatchMouseEvent", { type, x, y, button: "right", clickCount: 1 })
	await b.sleep(500)
}
const wheel = async (q, deltaY, times) => {
	const [x, y] = await point(q)
	for (let i = 0; i < times; i++) {
		await b.send("Input.dispatchMouseEvent", { type: "mouseWheel", x, y, deltaX: 0, deltaY, modifiers: 2 })
		await b.sleep(80)
	}
	await b.sleep(400)
}
const draw = (icon, bg, fg, side = 480, type = "image/png") =>
	b.run(`new Promise(done => {
		const i = new Image()
		i.onload = () => { const c = document.createElement('canvas'); c.width = c.height = ${side}; c.getContext('2d').drawImage(i, 0, 0, ${side}, ${side}); done(c.toDataURL('${type}', .9)) }
		i.src = 'data:image/svg+xml,' + encodeURIComponent(${JSON.stringify(`<svg xmlns="http://www.w3.org/2000/svg" width="480" height="480" viewBox="0 0 48 48"><rect width="48" height="48" fill="${bg}"/><circle cx="24" cy="24" r="17" fill="#fff" opacity=".38"/><g transform="translate(12.5 12.5) scale(.96)" color="${fg}" stroke-width="1.5">${icons[icon].body.replaceAll('stroke-width="2"', 'stroke-width="1.5"')}</g></svg>`)})
	})`)

try {
	await size(800)
	await call("/settings", { checkUpdates: false })
	await b.goto(O + "/")
	await shot("empty")

	const state = await (await fetch(O + "/api/state")).json()
	const ids = {}
	const rel = {}
	for (const [name, shop, avatars, versions, cat, icon, bg, fg] of [...PRODUCTS].reverse()) {
		let productId
		for (const v of versions) {
			const f = await up(String(name) + "_v" + String(v) + ".zip", await mk(name, v, name === "猫耳ヘッドホン"))
			const version = [...v.split("."), "0", "0"].slice(0, 3).join(".")
			const { id } = await call("/releases", {
				...(productId
					? { productId }
					: {
							product: {
								name,
								shop,
								url: `https://example.com/items/${1001 + PRODUCTS.findIndex((p) => p[0] === name)}`,
							},
						}),
				label: v,
				version,
				avatars,
				files: [{ hash: f.hash, kind: "unity" }],
			})
			await call(`/releases/${id}/finalize`, { allowUnbuilt: true })
			rel[`${String(name)} ${String(v)}`] = id
			productId ??= (await (await fetch(`${O}/api/releases/${id}`)).json()).product.id
		}
		ids[name] = productId
		await call(`/products/${productId}/thumbnail`, { image: await draw(icon, bg, fg) })
		await call("/products/bulk", {
			ids: [productId],
			categoryId: state.categories[cat].id,
			...(name !== "猫耳ヘッドホン" ? { published: true } : {}),
		})
	}
	const tag = (names, t) => call("/products/bulk", { ids: names.map((n) => ids[n]), addTags: [t] })
	await tag(["セーラー服セット", "ロングコート", "編み上げブーツ"], "学生")
	await tag(["夏祭りの浴衣", "魔法の杖"], "イベント用")
	await tag(["丸眼鏡", "猫耳ヘッドホン", "革の肩掛け鞄"], "普段用")
	const clothes = (await call("/folders", { name: "衣装", parentId: null })).id
	const editing = (await call("/folders", { name: "改変中", parentId: null })).id
	await call("/products/bulk", {
		ids: ["セーラー服セット", "ロングコート", "夏祭りの浴衣"].map((n) => ids[n]),
		folderId: clothes,
	})
	await call("/products/bulk", { ids: [ids["アバターB"]], folderId: editing })
	await call("/products/bulk", { ids: [ids["アバターA"], ids["丸眼鏡"]], folderId: "0000000000000001" })
	for (const n of [A, B]) await call("/avatar-links", { name: n, productId: ids[n] })
	const outfit = (
		await call("/sets", {
			name: "学生服コーデ",
			items: [
				{ productId: ids[A], releaseId: null },
				{ productId: ids["セーラー服セット"], releaseId: rel["セーラー服セット 1.1"] },
				{ productId: ids["ツインテール"], releaseId: null },
				{ productId: ids["編み上げブーツ"], releaseId: null },
				{ productId: ids["丸眼鏡"], releaseId: null },
			],
		})
	).id
	await call(
		`/sets/${outfit}`,
		{ note: "アバターA の撮影会用の組み合わせです。衣装は 1.1 に固定しています。" },
		"PATCH",
	)
	await call("/sets", {
		name: "撮影の小物",
		items: ["魔法の杖", "座りポーズ集", "革の肩掛け鞄"].map((n) => ({ productId: ids[n], releaseId: null })),
	})
	await up("冬の制服_ver1.0.zip", await mk("冬の制服", "1.0"))
	await up("ロングコート_v1.1.0.zip", await mk("ロングコート", "1.1.0"))
	await up("星のイヤリング_202512.zip", await mk("星のイヤリング", "1"))

	await b.goto(O + "/")
	await b.sleep(800)
	const open = (n) =>
		b.run(
			`[...document.querySelectorAll('.cards li')].find(e => e.querySelector('.name').textContent === '${n}').querySelector('button').click()`,
		)
	const row = (t) => `[...document.querySelectorAll('tbody tr')].find(r => r.textContent.includes('${t}'))`
	const closeModal = async () => {
		await b.run(`document.querySelector('.modal [data-slot=close]').click()`)
		await b.sleep(400)
	}
	await shot("plain")
	await wheel(".cards li", -100, 5)
	await shot("item-scale")
	await press(".item-scale button")
	await context(".cards li::ロングコート")
	await b.run(
		`[...document.querySelectorAll('[role=menuitem]')].find(e => e.textContent.includes('フォルダに移動'))?.dispatchEvent(new PointerEvent('pointermove', { bubbles: true, pointerType: 'mouse' }))`,
	)
	await b.sleep(500)
	await shot("product-menu")
	await esc()
	await esc()
	await open("セーラー服セット")
	await b.sleep(400)
	await shot("library")
	await crop("panel-detail", ".panel")
	await b.run(`document.querySelector('.panel-body').scrollTop = 9999`)
	await crop("publish", ".panel", { rings: [".panel .checks > :nth-child(2)"] })
	await b.tab("バージョン")
	await b.sleep(300)
	await shot("versions")
	await crop("panel-versions", ".panel", { h: 370, rings: [".panel button::Assets 導入"] })
	await b.run(
		`[...document.querySelectorAll('.panel button[aria-expanded]')].find(e => e.textContent.includes('1.1.0')).click()`,
	)
	await b.sleep(500)
	await press('.panel [aria-label$="その他の操作"]')
	await crop("release-menu", ".panel", { h: 490 })
	await esc()
	await b.click("ファイル構成")
	await b.sleep(600)
	await b.run(
		`[...document.querySelectorAll('[role=treeitem]')].find(e => e.textContent.includes('はじめに')).click()`,
	)
	await b.sleep(700)
	await shot("files")
	await crop("files-doc", ".modal")
	await closeModal()
	await open("猫耳ヘッドホン")
	await b.sleep(400)
	await crop("unbuildable", ".panel", { h: 330 })
	await b.run(`document.querySelector('.panel > header button').click()`)
	await b.sleep(300)
	await open("夏祭りの浴衣")
	await b.sleep(400)
	await b.tab("バージョン")
	await b.sleep(500)
	await crop("panel-license", ".panel", { h: 370, rings: ['.panel [aria-label="利用規約を表示"]'] })
	await press('.panel [aria-label="利用規約を表示"]')
	await b.sleep(700)
	await crop("license", "[role=dialog]")
	await closeModal()
	await b.run(`document.querySelector('.panel > header button').click()`)
	await b.sleep(300)

	for (const i of [1, 2, 5, 6]) await b.run(`document.querySelectorAll('.cards .row-check')[${i}].click()`)
	await b.sleep(400)
	const bar = (t) =>
		tap(
			`[...document.querySelectorAll('main button')].findLast(e => e.textContent.trim() === '${t}' || e.getAttribute('aria-label') === '${t}')`,
		)
	await bar("対応アバター")
	await b.send("Input.insertText", { text: "アバターC" })
	await shot("bulk-avatar")
	await esc()
	await b.sleep(400)
	await bar("Packages")
	await shot("bulk-alcom")
	await esc()
	await b.sleep(400)
	await bar("セット")
	await shot("bulk-set")
	await esc()
	await b.sleep(400)
	for (let i = 0; i < 3 && !(await b.run(`!!document.querySelector('[role=dialog]')`)); i++) {
		await bar("Assets")
		await b.sleep(1000)
	}
	await b.sleep(2000)
	await crop("install-multi", "[role=dialog]")
	await closeModal()
	await bar("ゴミ箱へ")
	await b.sleep(700)
	await away()
	await save("trash-undo")
	await b.click("元に戻す")
	await b.sleep(900)
	await esc()

	await b.run(`document.querySelector('[aria-label=リスト]').click()`)
	await shot("list")
	await b.run(`document.querySelector('[aria-label=画像]').click()`)
	await b.sleep(400)
	await press(".menus button::対応アバター")
	await crop("filter", "main", { h: 420 })
	await esc()
	const tick = (t) =>
		b.run(
			`[...document.querySelectorAll('.menu label')].find(e => e.textContent.trim().startsWith('${t}')).click()`,
		)
	await press(".menus button::対応アバター")
	await tick("アバターA")
	await b.sleep(300)
	await esc()
	await press(".menus button::ショップ")
	await tick("ショップB")
	await tick("ショップC")
	await b.sleep(400)
	await b.run(`document.activeElement.blur()`)
	await shot("filtered")
	await esc()
	await b.click("すべて解除")
	await b.sleep(300)
	const menuShot = async (name, menu, value) => {
		await press(".menus button::" + menu)
		await tick(value)
		await b.sleep(400)
		await b.run("document.activeElement.blur()")
		await crop(name, "main", { h: 620 })
		await esc()
		await b.click("すべて解除")
		await b.sleep(300)
	}
	await menuShot("by-avatar", "対応アバター", "アバターB")
	await menuShot("by-shop", "ショップ", "ショップC")
	await menuShot("by-tag", "タグ", "学生")
	await menuShot("by-state", "状態", "Packages 導入不可")
	await b.tab("衣装")
	await b.run("document.activeElement.blur()")
	await b.sleep(400)
	await crop("by-category", "main", { h: 620 })
	await b.tab("すべて")
	await press(".menus [role=combobox]")
	await b.sleep(300)
	await crop("by-period", "main", { h: 620 })
	await esc()
	await press(".menus button::利用規約")
	await b.sleep(400)
	await b.run("document.activeElement.blur()")
	await crop("filter-license", "main", { h: 620 })
	await esc()
	const find = (t) =>
		b.run(
			`(() => { const e = document.querySelector('.search input'); e.value = ${JSON.stringify("")} + '${t}'; e.dispatchEvent(new Event('input', { bubbles: true })) })()`,
		)
	await find("ショップB")
	await b.sleep(500)
	await press("main h2")
	await b.run(`document.activeElement.blur()`)
	await shot("search")
	await find("")
	await b.sleep(300)

	await b.click("未整理")
	await shot("inbox")
	await crop("inbox-row", "main", { h: 330, rings: ["tbody tr:nth-child(2) td:last-child button:last-of-type"] })
	await b.run(`document.querySelectorAll('.row-check').forEach(e => e.click())`)
	await crop("inbox-bulk", "main", { h: 330, rings: [".bulk button::1つの", ".bulk button::個別に"] })
	await b.click("個別に一括登録")
	await b.sleep(600)
	await crop("batch", ".modal")
	await save("batch-full")
	await closeModal()
	await b.run(`document.querySelectorAll('.row-check').forEach(e => e.checked && e.click())`)
	await b.run(`${row("ロングコート")}.querySelector('td:last-child button:last-of-type').click()`)
	await b.sleep(800)
	await crop("release", ".modal", { rings: [".modal button::確定"] })
	await crop("release-files", ".modal .targets", { pad: 18, py: 4 })
	await closeModal()
	await drag("dragenter")
	await shot("add-drop")
	await drag("dragleave")

	await call("/products/check", { ids: Object.values(ids).slice(0, 6), open: false })
	await b.click("更新の確認")
	await b.sleep(2300)
	await shot("check")
	for (const i of [0, 1, 2]) await b.run(`document.querySelectorAll('[data-mark] .row-check')[${i}].click()`)
	await crop("check-open", "main", { h: 420, rings: [".bulk button::商品ページを開く"] })

	const coat = (await (await fetch(O + "/api/products/" + ids["ロングコート"])).json()).packages[0]
	makeProjects(root, alcomDir, colors, { [coat.vpmName]: ["ロングコート", "1.0.2"] })
	const mask = () =>
		b.run(
			`document.querySelectorAll('.page .note:not(.meta), .page .meta > span:first-child').forEach(e => { if (/[A-Z]:/.test(e.textContent)) e.textContent = 'D:\\\\Unity\\\\' + e.textContent.split('\\\\').pop() })`,
		)
	for (const p of (await (await fetch(O + "/api/projects")).json()).projects.slice(0, 3)) {
		await call("/projects/" + p.id + "/scan", {})
		for (let i = 0; i < 40; i++) {
			await b.sleep(250)
			if (!(await (await fetch(O + "/api/projects/" + p.id)).json()).scanning) break
		}
	}
	const listed = (await (await fetch(O + "/api/projects")).json()).projects
	const project = (n) => "/projects/" + listed.find((p) => p.name === n).id
	await call(project("アバターB 夏祭り"), { favorite: true, note: "夏のイベント用に改変しています。" }, "PATCH")
	await call(project("アバターA 学生服"), { note: "撮影会の衣装を調整中" }, "PATCH")
	await b.click("Unity プロジェクト", "button.justify-between")
	await b.sleep(3500)
	await mask()
	await shot("projects")
	await crop("projects-columns", "main", { h: 330 })
	await press('main [aria-label="画像"]')
	await b.sleep(1000)
	await shot("projects-cards")
	await press('main [aria-label="リスト"]')
	await b.sleep(600)
	await press('main [aria-label="並び順"]')
	await b.sleep(400)
	await crop("projects-sort", "main", { h: 440 })
	await esc()
	await b.tab("更新が必要")
	await b.sleep(2000)
	await mask()
	await shot("project-updates")
	await b.tab("すべて")
	await b.sleep(800)
	await b.run(`${row("アバターA 学生服")}.click()`)
	await b.sleep(2500)
	await mask()
	await press('.project-head [aria-label="そのほかの操作"]')
	await b.sleep(500)
	await shot("project-more")
	await showCredits(b, worldCredits)
	await press("[role=menuitem]::クレジットを作成")
	await b.sleep(2500)
	await crop("project-credits", "[role=dialog]")
	await esc()
	await b.sleep(500)
	await press(".project-items .row-name::セーラー服セット")
	await b.sleep(600)
	await shot("project")
	await crop("project-part", "main", { h: 580 })
	const menu = async (item) => {
		const [x, y] = await b.run(
			`(r => [r.x + r.width / 2, r.y + r.height / 2])(${row("編み上げブーツ")}.querySelector('[aria-label=操作]').getBoundingClientRect())`,
		)
		await b.mouse(x, y)
		await b.sleep(1000)
		if (item) await press(`[role=menuitem]::${item}`)
		await b.sleep(1500)
	}
	await menu()
	await shot("project-menu")
	await esc()
	await menu("削除")
	await shot("project-remove")
	await press("[role=dialog] button::キャンセル")
	await menu("導入方法の変更")
	await shot("project-move")
	await press("[role=dialog] button::閉じる")
	await b.sleep(500)
	await press('[aria-label="プロジェクトの一覧に戻る"]')
	await b.sleep(1000)
	await b.run(`${row("撮影用ワールド")}.click()`)
	await b.sleep(4000)
	await mask()
	await press(".avatars button")
	await b.sleep(2500)
	await crop("project-world", "[role=dialog]")
	await esc()
	await b.sleep(500)
	await press('[aria-label="プロジェクトの一覧に戻る"]')
	await b.sleep(1000)
	await b.run(`${row("アバターA 学生服")}.click()`)
	await b.sleep(2500)
	const pick = async (label, name) => {
		await press(`[role=dialog] [aria-label="${label}"]`)
		await b.sleep(400)
		await b.run(
			`[...document.querySelectorAll('[role=option]')].find(e => e.textContent.includes('${name}')).click()`,
		)
		await b.sleep(600)
	}
	await b.click("Assets 導入", ".page-head button")
	await b.sleep(900)
	await pick("商品を追加", "セーラー服セット")
	await b.sleep(800)
	await crop("project-add", "[role=dialog]")
	await press("[role=dialog] [data-slot=footer] button::導入")
	for (let i = 0; i < 60 && !(await b.run(`!!document.querySelector('[role=dialog] [role=radiogroup]')`)); i++)
		await b.sleep(250)
	await b.sleep(400)
	await b.run(`[...document.querySelectorAll('[role=dialog] [role=radio]')].at(-1).click()`)
	await b.sleep(400)
	await crop("project-plan", "[role=dialog]")
	await press("[role=dialog] [data-slot=footer] button::導入")
	await b.sleep(5000)
	await press(".project-items .row-name::セーラー服セット")
	await b.sleep(400)
	await b.tab("バージョン")
	await b.sleep(400)
	await press(".panel .fold button::導入先")
	await b.sleep(500)
	await mask()
	await crop("project-uses", ".panel", { h: 300 })
	await b.run(`document.querySelector('.panel > header button').click()`)

	await b.click("学生服コーデ", "button.justify-between")
	await b.sleep(1500)
	await shot("set")
	await press('main [aria-label="ツインテール のバージョン"]')
	await b.sleep(500)
	await crop("set-version", "main", { h: 420 })
	await esc()
	for (let i = 0; i < 3 && !(await b.run(`!!document.querySelector('[role=dialog]')`)); i++) {
		await press("main button::まとめて導入")
		await b.sleep(1000)
	}
	await b.sleep(2000)
	await crop("set-install", "[role=dialog]")
	await closeModal()
	await b.click("すべての商品", "button.justify-between")
	await b.sleep(800)
	await press(".menus button::プロジェクト")
	await b.sleep(400)
	await b.run("document.activeElement.blur()")
	await crop("filter-project", "main", { h: 620 })
	await esc()

	await b.click("試着室", "button.justify-between")
	await b.sleep(1500)
	await shot("fitting-avatars")
	await press(".cards li button::アバターA")
	await b.sleep(2500)
	for (const n of ["セーラー服セット", "ツインテール", "編み上げブーツ", "丸眼鏡"]) {
		await press(".rack li button::" + n)
		await b.sleep(1200)
	}
	await shot("fitting")

	await b.click("設定")
	await b.tab("Packages 導入")
	await b.sleep(500)
	await crop("alcom-add", ".pref", { w: 920, pad: 16, rings: [".pref button::VCC・ALCOM に追加"] })
	await call("/alcom/shops", { shop: "ショップB", enabled: true })
	await b.click("未整理")
	await b.click("設定")
	await b.sleep(600)
	await shot("alcom")
	await crop("alcom-split", ".pref:nth-child(2)", { pad: 16, rings: [".shops button::VCC・ALCOM に追加"] })
	await b.run(`document.querySelector('.alcom-view').scrollIntoView({ block: 'center' })`)
	await crop("alcom-view", ".alcom-view", { pad: 4 })
	await b.run(`document.querySelector('main').scrollTop = 0`)
	await b.tab("ブラウザの拡張")
	await crop("pair-button", ".pref", { w: 780, pad: 16, rings: [".pref button::接続用のコードを表示"] })
	await b.click("拡張の導入手順")
	await b.sleep(500)
	await crop("extension-steps", ".pref", { pad: 16 })
	await b.click("拡張の導入手順")
	await b.click("接続用のコードを表示")
	await b.sleep(500)
	await crop("pair-code", ".pref", { w: 920, pad: 16 })
	await fromExtension("夏服ワンピース_v1.0.zip", await mk("夏服ワンピース", "1.0"), {
		itemId: "1234570",
		name: "夏服ワンピース",
		shop: "ショップF",
	})
	await b.click("未整理", "button.justify-between")
	await b.sleep(800)
	await crop("add-extension", "main", { h: 420, rings: ["tbody tr::夏服ワンピース"] })
	await b.click("設定", "button.justify-between")
	await b.sleep(400)
	await b.tab("一般")
	await b.sleep(400)
	await maskFolder()
	await crop("general", ".prefs", { pad: 18, py: -5 })
	await b.tab("種類とタグ")
	await crop("labels", ".prefs", { pad: 18 })
	await b.tab("アバター辞書")
	await b.sleep(400)
	await crop("dictionary", ".prefs", { pad: 18, h: 420 })
	await call("/motions", {
		motions: ["手を振る", "お辞儀"].map((name) => ({
			name,
			still: false,
			recording: { roles: ["hips"], limbs: {}, length: 1, frames: 2, data: "A".repeat(38) + "==" },
		})),
	})
	await call("/motions/layout", { hide: "spread" })
	await b.sleep(2500)
	await b.tab("モーションプレビュー")
	await b.sleep(2500)
	await crop("motions", ".prefs", { pad: 18 })
	await crop("app-version", ".app-name", { pad: 10, py: 6, rings: [".app-version"] })
	await b.click("About", "button.justify-between")
	await b.sleep(2500)
	await shot("about")

	await akane({ b, call, up, crop, press, only })
	await seller({ b, O, root, dataDir, call, up, mk, shot, crop, save, draw, size, maskFolder })

	if (!dry) {
		const all = { ...JSON.parse(readFileSync(sizesFile, "utf8")), ...sizes }
		const lines = Object.entries(all).map(([k, [w, h]]) => `\t${JSON.stringify(k)}: [${w}, ${h}]`)
		writeFileSync(sizesFile, `{\n${lines.join(",\n")}\n}\n`)
	}
	const errors = b.events.filter((e) => e.method === "Runtime.exceptionThrown").length
	console.log(`${Object.keys(sizes).length}件を保存しました。画面のエラー ${errors}件`)
	if (skipped.length || errors) process.exitCode = 1
} finally {
	await b.close()
	server.kill()
	await sleep(800)
	rmSync(root, { recursive: true, force: true, maxRetries: 5 })
}

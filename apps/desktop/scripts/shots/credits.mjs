const PRODUCTS = [
	["星見の喫茶店 ワールドセット", "ショップA", "1.2", "required"],
	["アンティーク家具セット", "ショップB", "2.0", "free"],
	["天の川スカイボックス", "ショップC", "1.0", "required"],
	["観葉植物パック", "ショップD", "1.1", "free"],
	["ゆらめく水面シェーダー", "ショップE", "3.0.1", "required"],
	["木製の本棚と古書", "ショップB", "1.3", "free"],
	["ペンダントライト", "ショップF", "1.0", "free"],
	["レコードプレーヤー", "ショップF", "1.4", "unknown"],
	["雨音と焚き火の環境音", "ショップG", "1.0", "required"],
]
const PACKAGES = [
	["com.example.mirror", "ミラー切り替えスイッチ", "1.5.0", "ショップH"],
	["com.example.video", "動画プレーヤー", "2.1.0", "ショップI"],
	["com.vrchat.base", "VRChat SDK - Base", "3.10.1", "VRChat"],
	["com.vrchat.worlds", "VRChat SDK - Worlds", "3.10.1", "VRChat"],
]

export const worldCredits = {
	project: "星見の喫茶店",
	products: PRODUCTS.map(([name, shop, version, credit], i) => ({
		productId: `world-${i}`,
		name,
		shop,
		url: `https://example.com/items/${2001 + i}`,
		versions: [version],
		credit,
		condition: "",
	})),
	packages: PACKAGES.map(([name, displayName, version, author]) => ({
		name,
		displayName,
		version,
		author,
		url: author === "VRChat" ? "" : `https://example.com/tools/${name.split(".").pop()}`,
	})),
	extras: [
		{ name: "カップを置く音", by: "効果音サイトA", url: "https://example.com/sounds/301" },
		{ name: "夜更けのピアノ", by: "作曲者B", url: "" },
	],
}

export const showCredits = (b, credits) =>
	b.run(`(() => {
		const real = window.fetch
		window.fetch = (input, init) => {
			if (!String(input.url ?? input).endsWith("/credits")) return real(input, init)
			window.fetch = real
			return Promise.resolve(Response.json(${JSON.stringify(credits)}))
		}
	})()`)

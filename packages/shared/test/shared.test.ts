import { describe, expect, it } from "vitest"
import {
	AVATARS,
	avatarDetector,
	avatarKey,
	compareVersions,
	findAvatar,
	guessName,
	isBoothImage,
	clip,
	isPlainVersion,
	nextPatch,
	normalizeVersion,
	parseDownloadUrl,
	parseFileUrl,
	parseItemUrl,
	parseManageUrl,
} from "../src"

describe("バージョンの整形", () => {
	it.each([
		["2.0", "2.0.0"],
		["v1.2", "1.2.0"],
		["Ver.1.2.3", "1.2.3"],
		["202512", "202512.0.0"],
		["01.02", "1.2.0"],
		["１.５", "1.5.0"],
	])("%s → %s", (input, output) => expect(normalizeVersion(input)).toBe(output))
	it.each(["1.2b", "最新版", "", "1.2.3.4"])("%s は変換しない", (input) => expect(normalizeVersion(input)).toBeNull())

	it("大小を比べる", () => {
		expect(compareVersions("1.10.0", "1.9.0")).toBe(1)
		expect(compareVersions("1.0.0-beta.2", "1.0.0-beta.10")).toBe(-1)
		expect(compareVersions("1.0.0", "1.0.0-rc")).toBe(1)
	})
	it("使用済みを避けて末尾を上げる", () => expect(nextPatch("1.2.0", ["1.2.1", "1.2.2"])).toBe("1.2.3"))
	it("先頭の 0 を許さない", () => expect(isPlainVersion("1.02.0")).toBe(false))
})

describe("ファイル名の解析", () => {
	it.each([
		["MORTELLE_Shinano_1.0.zip", "MORTELLE_Shinano", "1.0.0"],
		["rVRCc-v0.1.4.zip", "rVRCc", "0.1.4"],
		["Shinano_Stockings_202512.zip", "Shinano_Stockings", "202512.0.0"],
		["衣装 ver2 (1).zip", "衣装", "2.0.0"],
		["Outfit(v1.2).unitypackage", "Outfit", "1.2.0"],
	])("%s", (file, base, version) => expect(guessName(file)).toMatchObject({ base, version }))
	it.each(["avatar.zip", "Style_487.zip", "avatar_最新.zip"])("%s はバージョンなし", (file) =>
		expect(guessName(file).version).toBeNull(),
	)
})

describe("BOOTH の URL", () => {
	it("ID を取り出す", () => {
		expect(parseDownloadUrl("https://booth.pm/downloadables/123")).toBe("123")
		expect(parseItemUrl("https://booth.pm/ja/items/456")).toBe("456")
		expect(parseItemUrl("https://shop.booth.pm/items/456")).toBe("456")
		expect(parseManageUrl("https://manage.booth.pm/items/1/downloadables/2")).toEqual({ itemId: "1", fileId: "2" })
	})
	it.each([
		"http://booth.pm/",
		"https://booth.pm.evil.test/",
		"https://evilbooth.pm/",
		"https://booth.pm:8443/",
		"https://a@booth.pm/",
		"javascript:alert(1)",
	])("%s を拒否する", (url) => expect(parseItemUrl(`${url}items/1`)).toBeNull())
	it("BOOTH の画像だけを受け付ける", () => {
		expect(isBoothImage("https://booth.pximg.net/c/300x300/a.jpg")).toBe(true)
		expect(isBoothImage("https://booth.pximg.net.evil.test/a.jpg")).toBe(false)
		expect(isBoothImage("https://a@booth.pximg.net/a.jpg")).toBe(false)
		expect(isBoothImage("not a url")).toBe(false)
	})
	it("空白を詰めて切り詰める", () => {
		expect(clip("  a \n b  ", 10)).toBe("a b")
		expect(clip("abcdef", 3)).toBe("abc")
		expect(clip(1, 3)).toBe("")
	})
})

describe("転送先の URL", () => {
	it("ファイル ID が一致する場合だけ、商品 ID を返す", () => {
		expect(parseFileUrl("https://s6.booth.pm/x/f/5/10/a.zip?sig=x", "10")).toBe("5")
		expect(parseFileUrl("https://s6.booth.pm/x/f/5/10/a.zip", "11")).toBeNull()
		expect(parseFileUrl("", "10")).toBeNull()
	})
})

describe("対応アバターの検出", () => {
	const detectAvatars = avatarDetector(AVATARS)
	it.each([
		["【桔梗・しなの対応】セーラー服", ["桔梗", "しなの"]],
		["sailor_for_Shinano_v1", ["しなの"]],
		["マヌカ用", ["マヌカ"]],
		["SaltedCoat", []],
		["もえもえライムグリーン", []],
		["桔梗ちゃん専用", ["桔梗"]],
		["幽狐族のお姉様用", ["幽狐"]],
		["ひきくまりのクマリ", ["クマリ"]],
		["【トラスとウェッジ対応】", ["トラス", "ウェッジ"]],
		["彼方＆此方", ["彼方", "此方"]],
		["ﾅｷﾞﾁｬﾝ用", ["ナギちゃん"]],
		["dress_CyberCat2.0_v1", ["CyberCat2.0"]],
		["New NecoMaid対応", ["New NecoMaid"]],
		["Hayakawa_Aoi", ["早川葵"]],
		["マヌカ_U_v1", ["マヌカ"]],
		["U用", ["U"]],
		["rengyo(lilToon)_v1.9", ["連翹"]],
		["Glint_Eye [Stier/シュティーア]", ["シュティーアー"]],
		["セレスティア用", ["セレスティア"]],
	])("%s", (text, names) => {
		expect(detectAvatars([text])).toEqual(names)
	})
	it("汎用の表記を検出する", () => {
		expect(detectAvatars(["汎用サングラス", "【全アバター対応】帽子", "汎用"])).toEqual(["汎用"])
	})
	it("辞書の名前と別名に、意図しない重複がない", () => {
		const owners = new Map<string, string[]>()
		for (const { name, aliases } of AVATARS)
			for (const text of [name, ...aliases])
				owners.set(avatarKey(text), [...(owners.get(avatarKey(text)) ?? []), name])
		expect([...owners.values()].filter((names) => names.length > 1)).toEqual([["トラス", "ウェッジ"]])
	})
	it("別名や表記の揺れを、辞書の名前に統一する", () => {
		expect(
			["KIKYO", "シナノ", "幽狐族のお姉様", "トラスとウェッジ", "未登録"].map(
				(name) => findAvatar(name, AVATARS)?.name,
			),
		).toEqual(["桔梗", "しなの", "幽狐", undefined, undefined])
	})
	it("登録済みの名前も使う", () => {
		expect(avatarDetector([{ name: "うちの子", aliases: [] }])(["うちの子専用コート", "うちの子_服"])).toEqual([
			"うちの子",
		])
	})
})

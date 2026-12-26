export interface AvatarEntry {
	name: string
	aliases: string[]
}

export const AVATARS: AvatarEntry[] = (
	[
		["汎用", "全アバター", "universal"],
		["キプフェル", "kipfel"],
		["しなの", "shinano"],
		["マヌカ", "manuka"],
		["ミルティナ", "miltina"],
		["ルルネ", "rurune"],
		["まめひなた", "mamehinata"],
		["桔梗", "kikyo"],
		["セレスティア", "selestia"],
		["ショコラ", "chocolat"],
		["しお", "sio"],
		["ゾメ", "avzomend"],
		["カリン", "karin"],
		["真冬", "mafuyu"],
		["RadDollV3"],
		["狛乃", "komano"],
		["舞夜"],
		["ラスク", "rusk"],
		["ミルフィ", "milfy"],
		["萌", "moe"],
		["フェリス", "felis"],
		["瑞希", "mizuki"],
		["ラシューシャ", "lasyusha"],
		["シフォン", "chiffon"],
		["幽狐", "幽狐族のお姉様", "幽狐族", "yukozoku", "yuuko", "yuko"],
		["エク", "eku"],
		["マリシア", "marycia"],
		["真央", "mao"],
		["墨惺", "bokusei"],
		["竜胆", "rindo"],
		["イチゴ", "ichigo"],
		["Lapwing"],
		["ルミナ", "lumina"],
		["ラムネ", "ramune"],
		["リナシータ", "rinasciita"],
		["アッシュ", "ash"],
		["愛莉", "airi"],
		["ライム", "lime"],
		["ハオラン", "haolan"],
		["うささき", "usasaki"],
		["プラチナ"],
		["ナナセ", "ナナセ・ノワール", "nanase"],
		["ナユ", "nayu"],
		["デルタフレア", "deltaflare"],
		["彼方", "kanata"],
		["此方", "konata"],
		["ヨル", "yoru"],
		["斑霞", "hanka"],
		["ソフィナ", "sophina"],
		["フィオナ", "fiona"],
		["いぬいぬ", "inuinu"],
		["ウルフェリア", "wolferia"],
		["アルエ", "alue"],
		["凪", "nagi"],
		["みなほし", "minahoshi"],
		["くうた", "kuuta"],
		["プラム", "plum"],
		["サフィー", "sapphy"],
		["U"],
		["まよ", "mayo"],
		["ミーシェ", "mieshe"],
		["しずく", "びしょぬれのしずくさん", "shizuku", "shizukusan"],
		["ここあ", "cocoa"],
		["狐雪", "koyuki"],
		["ソラハ", "soraha"],
		["New NecoMaid"],
		["止丸式初音ミクNT", "tomarushiki hatsune miku nt"],
		["華夜", "kaya"],
		["ネメシス", "nemesis"],
		["ハムちゃん"],
		["しらつめ", "shiratsume"],
		["早川葵", "hayakawa aoi"],
		["ナギちゃん", "nagichan"],
		["イリス", "iris"],
		["Grus"],
		["リーメ", "leeme"],
		["リーバ", "reeva"],
		["ルーナリット", "lunalit"],
		["ラズリ", "lazuli"],
		["リルモワ", "liloumois"],
		["ミント"],
		["ルゼブル", "lzebul"],
		["カルネ", "kalne"],
		["センティッドV2", "scentedv2"],
		["ゆめか", "yumeka"],
		["碼希", "maki"],
		["CyberCat2.0"],
		["リーファ", "leefa"],
		["エルシオン", "elusion"],
		["京狐", "kyoko", "keiko"],
		["ロポリこん", "lopolicon"],
		["みみのこ", "miminoko"],
		["フレア"],
		["あのん", "anon"],
		["しゅあん", "shuan"],
		["マキナ", "makina"],
		["クマリ", "ひきくまりのクマリ", "kumari", "hikikumari no kumari"],
		["りりか", "ririka"],
		["トラス", "トラスとウェッジ"],
		["ウェッジ", "トラスとウェッジ"],
		["シアン", "cian"],
		["アルディナ", "aldina"],
		["ユギ", "yugi"],
		["ミヨ", "miyo"],
		["めいゆん", "meiyun"],
		["水瀬", "minase"],
		["森羅", "shinra"],
		["輝夜", "kaguya"],
		["ソルト", "salt"],
		["薄荷", "hakka"],
		["透羽", "tounoha"],
		["イメリス", "imeris"],
		["イヨ", "iyo"],
		["まるぼでぃ", "marubody"],
		["右近弐式", "ukon2nd"],
		["右近", "ukon"],
		["うらら", "urara"],
		["卯月", "uzuki"],
		["りる", "riru"],
		["ミュリシア"],
		["シアノス", "cyanos"],
		["ネミア", "nemia"],
		["リセ", "lise"],
		["ルキフェル", "lucifer"],
		["TubeRose"],
		["りとり", "ritori"],
		["コトカ", "kotoka"],
		["連翹", "rengyo"],
		["セレスト"],
		["ネモフィラ", "nemophila"],
		["Azure"],
		["シュティーアー", "シュティーア", "stier"],
	] as [string, ...string[]][]
).map(([name, ...aliases]) => ({ name, aliases }))

const SEPARATOR = /[\s_\-.・/／、,，&＆+＋【】[\]()（）「」『』〈〉《》|｜:：!！~〜*＊☆★◆■●]+/
const SUFFIX = /(?:専用|対応|用|版|ver)+$/
const HONORIFIC = /(?:ちゃん|さん|くん)$/
const MAX_PARTS = 5

const fold = (text: string) =>
	text
		.normalize("NFKC")
		.toLowerCase()
		.replace(/[ァ-ヶ]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 0x60))
		.trim()
const split = (text: string) => fold(text).split(SEPARATOR).filter(Boolean)

export const avatarKey = (text: string): string => split(text).join("") || fold(text)
export const cleanAlias = (text: string): string => text.normalize("NFKC").toLowerCase().replace(/\s+/g, " ").trim()

export function findAvatar<T extends AvatarEntry>(name: string, dictionary: T[]): T | null {
	const key = avatarKey(name)
	const exact = dictionary.find((a) => a.name === name) ?? dictionary.find((a) => avatarKey(a.name) === key)
	if (exact) return exact
	const found = dictionary.filter((a) => a.aliases.some((alias) => avatarKey(alias) === key))
	return found.length === 1 ? found[0]! : null
}

export function avatarDetector(dictionary: AvatarEntry[]): (texts: string[]) => string[] {
	const words = new Map<string, Set<string>>()
	const phrases = new Map<string, Set<string>>()
	for (const { name, aliases } of dictionary) {
		for (const text of [name, ...aliases]) {
			const key = avatarKey(text)
			for (const map of split(text).length > 1 ? [words, phrases] : [words])
				map.set(key, (map.get(key) ?? new Set()).add(name))
		}
	}
	const lookup = (map: Map<string, Set<string>>, text: string) => {
		const part = text.replace(/^対応/, "")
		const bare = part.replace(SUFFIX, "")
		for (const key of new Set([text, part, bare, bare.replace(HONORIFIC, "")])) {
			const names = map.get(key)
			if (names && (key !== text || !/^[a-z0-9]$/.test(key))) return names
		}
		return []
	}
	return (texts) => {
		const found = new Set<string>()
		for (const text of texts) {
			const parts = split(text)
			for (const [i, part] of parts.entries()) {
				for (const name of lookup(words, part)) found.add(name)
				if (!phrases.size) continue
				for (let end = i + 2; end <= Math.min(parts.length, i + MAX_PARTS); end++) {
					for (const name of lookup(phrases, parts.slice(i, end).join(""))) found.add(name)
				}
			}
		}
		return [...found]
	}
}

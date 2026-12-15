import { Deps, HttpsUrl, PACKAGE_NAME, Placement, plainText, Sha256 } from "@avatance/shared"
import { z } from "zod"
import { Id } from "../ids"
import { isReserved } from "../inspect"
import { isLocalName } from "../library/names"
import { SLUG } from "../site"
import { isThumbnail } from "../webp"

const label = (message: string) =>
	z
		.string()
		.trim()
		.min(1, message)
		.max(200)
		.transform((text) => plainText(text).replaceAll("\n", " "))
const Label = z
	.string()
	.trim()
	.max(100)
	.transform((text) => plainText(text).replaceAll("\n", " "))
const usable = (id: string) => !isLocalName(`${id}.`) && !isReserved(`${id}.`)
const Slug = z.string().trim().max(60).regex(SLUG, "フォルダ名は半角の英小文字、数字、ハイフンで入力してください。")
const PublicUrl = (clean: (value: string) => string, optional = false) =>
	z
		.string()
		.trim()
		.max(1500)
		.transform((v) => v && (URL.parse(clean(v))?.href ?? "invalid"))
		.refine(
			(v) => (optional && !v) || (HttpsUrl.safeParse(v).success && !new URL(v).search),
			"公開 URL は、https から始まる URL を入力してください。",
		)

export const ProfileInput = z.object({
	name: label("ショップ名を入力してください。"),
	author: label("作者名を入力してください。"),
	prefix: z
		.string()
		.trim()
		.max(150)
		.regex(PACKAGE_NAME, "ID の先頭部分は com.example の形式で入力してください。")
		.refine(usable, "この ID は使用不可です。"),
	url: PublicUrl((v) => v.replace(/\/*$/, "/"), true),
	output: z
		.string()
		.trim()
		.max(1000)
		.refine((v) => !v || /^[a-z]:[\\/]./i.test(v), "出力先はドライブ名から始まるフォルダを入力してください。"),
})
export const KeyName = label("鍵の名前を入力してください。")
export const Passphrase = z.string().min(12, "パスフレーズは12文字以上で入力してください。").max(500)
export const decode = (text: string) => Buffer.from(text.slice(text.indexOf(",") + 1), "base64")
const Thumbnail = z
	.string()
	.max(1_000_000)
	.regex(/^data:image\/webp;base64,[A-Za-z0-9+/]+={0,2}$/, "画像の形式が不正です。")
	.refine((text) => isThumbnail(decode(text)), "画像の変換に失敗しました。")
	.nullable()
export const ItemInput = z
	.object({
		thumbnail: Thumbnail,
		name: label("商品名を入力してください。"),
		slug: Slug,
		keyId: Id.nullable(),
		category: Label,
		tags: z.array(Label).max(50),
		adult: z.boolean(),
	})
	.partial()
export const VariantInput = z
	.object({
		name: label("バリエーション名を入力してください。"),
		avatars: z.array(Label).max(200),
		slug: Slug,
		url: PublicUrl((v) => v).nullable(),
		keyId: Id.nullable(),
		packageId: z
			.string()
			.trim()
			.max(214)
			.regex(PACKAGE_NAME, "パッケージ ID は com.example.outfit の形式で入力してください。")
			.refine(usable, "このパッケージ ID は使用不可です。"),
	})
	.partial()
export const DraftVersion = z.object({
	id: Id.optional(),
	version: z.string().trim().max(100),
	description: z.string().trim().max(5000).transform(plainText).default(""),
	deps: Deps.default({}),
	placement: Placement.nullable().default(null),
	files: z
		.array(z.object({ sha256: Sha256, url: z.string().trim().max(2000).default("") }))
		.max(50, "ファイルは50件まで追加可能です。"),
})

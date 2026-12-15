import type { Seller } from "."
import type { PublicCheck } from "../../../shared/types"
import { UserError } from "../errors"
import { sha256 } from "../hash"
import type { Library } from "../library"
import { open } from "../signing"
import { thumbnailUrl } from "../webp"
import { placesOf } from "./format"

export class Verifier {
	private readonly lib: Library

	constructor(
		private readonly seller: Seller,
		private readonly load: (url: string) => Promise<string>,
		private readonly loadImage: (url: string) => Promise<Buffer>,
	) {
		this.lib = seller.lib
	}

	async verify(id: string): Promise<PublicCheck> {
		const row = this.seller.find("seller_variants", id)
		if (!row.envelope) throw new UserError("先に書き出してください。", 409)
		const { url } = placesOf(row).at(-1)!
		const mine = JSON.parse(row.envelope)[url] as string
		let text
		try {
			text = await this.load(url)
		} catch (error) {
			if (!(error instanceof UserError)) throw error
			return error.status === 404
				? {
						result: "missing",
						message: `${url} は未公開です。出力先フォルダの公開と、フォルダの階層を確認してください。`,
					}
				: { result: "error", message: error.message }
		}
		if (text.trim() === mine.trim()) return this.verifyImage(url, row.exported_thumbnail)
		for (const { public_key: key } of this.lib.all("SELECT public_key FROM seller_keys")) {
			try {
				const found = open(text, key)
				if (found.packageId !== row.package_id)
					return {
						result: "different",
						message: `別のバリエーション（${found.name}）の内容です。フォルダの階層を確認してください。`,
					}
				if (found.sequence < row.sequence)
					return {
						result: "old",
						message:
							"以前の内容を公開中です。公開の完了後も続く場合は反映まで数分待機してから再度確認してください。",
					}
				if (found.sequence === row.sequence) return this.verifyImage(url, row.exported_thumbnail)
				return {
					result: "different",
					message:
						"この PC で書き出したものより新しい内容を公開中です。別の PC で書き出した内容を読み込んでから書き出してください。",
				}
			} catch {}
		}
		return {
			result: "different",
			message: "書き出した内容と異なります。公開中のファイルと、フォルダの階層を確認してください。",
		}
	}

	private async verifyImage(url: string, hash: string | null): Promise<PublicCheck> {
		const data = hash ? await this.loadImage(thumbnailUrl(url)).catch(() => null) : null
		if (hash && (!data || sha256(data) !== hash)) {
			return {
				result: "different",
				message: `更新情報は公開中ですが、画像${data ? "が異なります" : "を取得できません"}。thumbnail.webp の公開を確認してください。公開の直後は反映まで数分待機してから再度確認してください。`,
			}
		}
		return { result: "same", message: "書き出した内容を公開中です。" }
	}
}

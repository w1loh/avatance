import { resolve } from "node:path"
import type { z } from "zod"
import type { SellerProfile } from "../../../shared/types"
import { UserError } from "../errors"
import type { Library } from "../library"
import { isInside, realAncestor } from "../paths"
import { Output } from "../site"
import type { ProfileInput } from "./inputs"

export class ShopProfile {
	constructor(private readonly lib: Library) {}

	get(): SellerProfile | null {
		const saved = this.lib.setting("sellerProfile")
		return saved ? JSON.parse(saved) : null
	}

	require(): SellerProfile {
		const profile = this.get()
		if (!profile) throw new UserError("先にショップ情報を入力してください。", 409)
		return profile
	}

	async save(input: z.infer<typeof ProfileInput>): Promise<void> {
		if (input.output) {
			const [data, output] = await Promise.all([
				realAncestor(this.lib.dataDir),
				realAncestor(resolve(input.output)),
			])
			if (isInside(data, output)) throw new UserError("素材の保存先の内部は出力先に指定不可です。")
		}
		if (!input.url && this.published())
			throw new UserError("書き出し済みの商品があるため、公開 URL を空欄に変更できません。", 409)
		this.lib.setSetting("sellerProfile", JSON.stringify(input))
	}

	published(): boolean {
		return !!this.lib.one("SELECT 1 FROM seller_variants WHERE envelope IS NOT NULL AND url IS NULL")
	}

	enabled(): boolean {
		const mode = this.lib.setting("sellerMode")
		return mode === null ? !!this.get() || !!this.lib.one("SELECT 1 FROM seller_items") : mode === "1"
	}

	async output(): Promise<Output> {
		const { output } = this.require()
		if (!output) throw new UserError("先に出力先フォルダを指定してください。", 409)
		return Output.open(output)
	}

	page(): boolean {
		return this.lib.setting("sellerPage") !== "0"
	}

	setPage(enabled: boolean): void {
		this.lib.setSetting("sellerPage", enabled ? "1" : "0")
	}
}

import type { License } from "@avatance/shared"
import type { z } from "zod"
import type { Seller } from "."
import { transaction } from "../db"
import { UserError } from "../errors"
import { newId } from "../ids"
import type { Library } from "../library"
import { now } from "../time"
import { decode, ItemInput, VariantInput } from "./inputs"

export const slugOf = (name: string) =>
	name
		.normalize("NFKC")
		.toLowerCase()
		.replace(/[^a-z0-9]+/g, "-")
		.slice(0, 60)
		.replace(/^-+|-+$/g, "")

export function unique(base: string, fallback: string, taken: string[]): string {
	if (base && !taken.includes(base)) return base
	for (let n = base ? 2 : 1; ; n++) {
		const name = `${base || fallback}-${n}`
		if (!taken.includes(name)) return name
	}
}

export class Catalog {
	private readonly lib: Library

	constructor(private readonly seller: Seller) {
		this.lib = seller.lib
	}

	addItem(raw: z.input<typeof ItemInput>): string {
		const {
			name,
			slug,
			keyId = null,
			category = "",
			tags = [],
			adult = false,
			thumbnail = null,
		} = ItemInput.required({ name: true }).parse(raw)
		this.seller.profile.require()
		if (keyId) this.seller.find("seller_keys", keyId)
		const taken = this.lib.all("SELECT slug FROM seller_items").map((r) => r.slug as string)
		if (slug && taken.includes(slug)) throw new UserError("同じフォルダ名が別の商品で使用されています。", 409)
		const id = newId()
		this.lib.run(
			"INSERT INTO seller_items (id, name, slug, key_id, category, tags, adult, thumbnail, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)",
			id,
			name!,
			slug ?? unique(slugOf(name!), "item", taken),
			keyId,
			category,
			JSON.stringify(tags),
			Number(adult),
			this.seller.images.save(thumbnail && decode(thumbnail)),
			now(),
		)
		return id
	}

	patchItem(id: string, raw: z.input<typeof ItemInput>): void {
		const row = this.seller.find("seller_items", id)
		const {
			name = row.name,
			slug = row.slug,
			keyId = row.key_id,
			category = row.category,
			tags = JSON.parse(row.tags),
			adult = row.adult,
			thumbnail,
		} = ItemInput.parse(raw)
		if (keyId) this.seller.find("seller_keys", keyId)
		if (this.lib.one("SELECT 1 FROM seller_items WHERE slug = ? AND id <> ?", slug, id))
			throw new UserError("同じフォルダ名が別の商品で使用されています。", 409)
		this.lib.run(
			"UPDATE seller_items SET name = ?, slug = ?, key_id = ?, category = ?, tags = ?, adult = ?, thumbnail = ? WHERE id = ?",
			name,
			slug,
			keyId,
			category,
			JSON.stringify(tags),
			Number(adult),
			thumbnail === undefined ? row.thumbnail : this.seller.images.save(thumbnail && decode(thumbnail)),
			id,
		)
		this.seller.images.clean()
	}

	setLicense(id: string, license: License | null): void {
		this.seller.find("seller_items", id)
		this.lib.run("UPDATE seller_items SET license = ? WHERE id = ?", license && JSON.stringify(license), id)
	}

	adoptLicense(id: string, license: License): void {
		const current = this.seller.find("seller_items", id).license
		if (current && !(JSON.parse(current) as License).document) return
		this.setLicense(id, license)
	}

	removeItem(id: string): void {
		this.seller.find("seller_items", id)
		this.lib.run("DELETE FROM seller_items WHERE id = ?", id)
		this.seller.images.clean()
	}

	addVariant(itemId: string, raw: z.input<typeof VariantInput>): string {
		const item = this.seller.find("seller_items", itemId)
		const { prefix } = this.seller.profile.require()
		const input = VariantInput.required({ name: true }).parse(raw)
		const taken = this.lib
			.all("SELECT slug FROM seller_variants WHERE item_id = ?", itemId)
			.map((r) => r.slug as string)
		if (input.slug && taken.includes(input.slug))
			throw new UserError("同じフォルダ名が別のバリエーションで使用されています。", 409)
		const slug = input.slug ?? unique(slugOf(input.name!), "variation", taken)
		const ids = this.lib.all("SELECT package_id FROM seller_variants").map((r) => r.package_id as string)
		if (input.packageId && ids.includes(input.packageId))
			throw new UserError("同じパッケージ ID が、別のバリエーションで使用されています。", 409)
		const id = newId()
		this.lib.run(
			"INSERT INTO seller_variants (id, item_id, name, slug, avatars, package_id, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)",
			id,
			itemId,
			input.name!,
			slug,
			JSON.stringify(input.avatars ?? []),
			input.packageId ?? unique(`${prefix}.${item.slug}.${slug}`, "", ids),
			now(),
		)
		return id
	}

	patchVariant(id: string, raw: z.input<typeof VariantInput>): void {
		const row = this.seller.find("seller_variants", id)
		const {
			name = row.name,
			slug = row.slug,
			packageId = row.package_id,
			url = row.url,
			keyId = row.key_id,
			avatars = JSON.parse(row.avatars),
		} = VariantInput.parse(raw)
		if (keyId) this.seller.find("seller_keys", keyId)
		if (
			this.lib.one(
				"SELECT 1 FROM seller_variants WHERE slug = ? AND item_id = ? AND id <> ?",
				slug,
				row.item_id,
				id,
			)
		)
			throw new UserError("同じフォルダ名が別のバリエーションで使用されています。", 409)
		if (this.lib.one("SELECT 1 FROM seller_variants WHERE package_id = ? AND id <> ?", packageId, id))
			throw new UserError("同じパッケージ ID が、別のバリエーションで使用されています。", 409)
		transaction(this.lib.db, () => {
			this.lib.run(
				"UPDATE seller_variants SET name = ?, slug = ?, package_id = ?, url = ?, key_id = ?, avatars = ? WHERE id = ?",
				name,
				slug,
				packageId,
				url,
				keyId,
				JSON.stringify(avatars),
				id,
			)
			if (packageId !== row.package_id)
				this.lib.run(
					"UPDATE seller_variants SET envelope = NULL, digest = NULL, places = '[]', exported_thumbnail = NULL WHERE id = ?",
					id,
				)
			this.seller.images.clean()
		})
	}

	removeVariant(id: string): void {
		this.seller.find("seller_variants", id)
		this.lib.run("DELETE FROM seller_variants WHERE id = ?", id)
		this.seller.images.clean()
	}
}

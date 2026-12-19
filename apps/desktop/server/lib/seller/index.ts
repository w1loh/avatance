import type { SellerData, SellerItem, SellerKey, SellerVariant } from "../../../shared/types"
import type { Row } from "../db"
import { UserError } from "../errors"
import type { Library } from "../library"
import { fetchImage, fetchText } from "../remote"
import { fingerprint } from "../signing"
import { Catalog } from "./catalog"
import { clientId, type Fetch } from "./cloudflare"
import { Drafts } from "./drafts"
import { Hosting } from "./hosting"
import { Images } from "./images"
import { Keys, type Vault } from "./keys"
import { ShopProfile } from "./profile"
import { Publisher } from "./publisher"
import { variantOf } from "./status"
import { Verifier } from "./verifier"

type Table = "seller_items" | "seller_variants" | "seller_versions" | "seller_keys"

const grouped = (rows: Row[], key: string) => {
	const map = new Map<string, Row[]>()
	for (const row of rows) map.set(row[key], [...(map.get(row[key]) ?? []), row])
	return (id: string) => map.get(id) ?? []
}

const toItem = (item: Row, variants: SellerVariant[]): SellerItem => ({
	id: item.id,
	name: item.name,
	slug: item.slug,
	keyId: item.key_id,
	boothItemId: item.booth_item_id,
	category: item.category,
	tags: JSON.parse(item.tags),
	adult: !!item.adult,
	thumbnail: item.thumbnail,
	license: item.license ? JSON.parse(item.license) : null,
	variants,
})

export class Seller {
	readonly profile: ShopProfile
	readonly images: Images
	readonly keys: Keys
	readonly drafts: Drafts
	readonly catalog: Catalog
	readonly publisher: Publisher
	readonly verifier: Verifier
	readonly hosting: Hosting

	constructor(
		readonly lib: Library,
		vault: Vault,
		load = fetchText,
		loadImage = fetchImage,
		request: Fetch = fetch,
	) {
		this.profile = new ShopProfile(lib)
		this.images = new Images(lib)
		this.keys = new Keys(this, vault)
		this.drafts = new Drafts(this)
		this.catalog = new Catalog(this)
		this.publisher = new Publisher(this)
		this.verifier = new Verifier(this, load, loadImage)
		this.hosting = new Hosting(this, vault, request)
	}

	find(table: Table, id: string): Row {
		const row = this.lib.one(`SELECT * FROM ${table} WHERE id = ?`, id)
		if (!row) throw new UserError("対象の項目が見つかりません。", 404)
		return row
	}

	private keyRows(): Map<string, Row> {
		return new Map(
			this.lib.all("SELECT * FROM seller_keys ORDER BY created_at, rowid").map((row) => [row.id as string, row]),
		)
	}

	overview(): SellerData {
		const profile = this.profile.get()
		const keys = this.keyRows()
		const shopKeyId = this.keys.shopKey()
		const takesAvatars = this.lib.labels.avatarRule("name")
		const variants = grouped(this.lib.all("SELECT * FROM seller_variants ORDER BY created_at, rowid"), "item_id")
		const versions = grouped(
			this.lib.all("SELECT * FROM seller_versions ORDER BY created_at DESC, rowid DESC"),
			"variant_id",
		)
		const items = this.lib.all("SELECT * FROM seller_items ORDER BY created_at, rowid").map((item) =>
			toItem(
				item,
				variants(item.id).map((row) =>
					variantOf({
						profile,
						item,
						row,
						versions: this.drafts.versions(row, versions(row.id)),
						shopKeyId,
						keys,
						takesAvatars,
					}),
				),
			),
		)
		const all = items.flatMap((i) => i.variants)
		return {
			profile,
			page: this.profile.page(),
			shopKeyId,
			items,
			pending: all.filter((v) => v.state === "ready").length,
			hosting: this.hosting.state(),
			hostingAvailable: !!clientId(),
			keys: [...keys.values()].map((row): SellerKey => ({
				id: row.id,
				name: row.name,
				fingerprint: fingerprint(row.public_key),
				uses: all.filter((v) => v.usedKeyId === row.id).length,
				backedUpAt: row.backed_up_at,
				createdAt: row.created_at,
			})),
		}
	}

	variant(id: string): { item: SellerItem; variant: SellerVariant } | null {
		const row = this.lib.one("SELECT * FROM seller_variants WHERE id = ?", id)
		if (!row) return null
		const item = this.find("seller_items", row.item_id)
		const variant = variantOf({
			profile: this.profile.get(),
			item,
			row,
			versions: this.drafts.versions(row),
			shopKeyId: this.keys.shopKey(),
			keys: this.keyRows(),
			takesAvatars: this.lib.labels.avatarRule("name"),
		})
		return { item: toItem(item, [variant]), variant }
	}
}

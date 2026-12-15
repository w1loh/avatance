import { AvatanceFile, type BoothProduct, compareVersions, type IndexPayload, itemUrl } from "@avatance/shared"
import type { Offer, OfferCheck, Package } from "../../shared/types"
import type { Row } from "./db"
import { UserError } from "./errors"
import type { Indexes } from "./indexes"
import type { Library } from "./library"
import { applyDetails, copyDetails } from "./library/merge"
import { isLocalName } from "./library/names"
import { PLACEHOLDER } from "./library/rules"
import { migrate, sources } from "./migration"
import { fingerprint, parseCard } from "./signing"
import { now } from "./time"

const toOffer = (row: Row) => ({
	card: AvatanceFile.parse(JSON.parse(row.card)),
	itemId: row.item_id as string | null,
	itemName: row.item_name as string | null,
	shop: row.shop as string | null,
})
type Pending = ReturnType<typeof toOffer>

export class Subscriptions {
	constructor(
		private readonly lib: Library,
		private readonly indexes: Indexes,
	) {}

	receive(text: string, item?: BoothProduct): { packageId: string; name: string; registered: boolean } {
		const card = parseCard(text)
		const { packageId, name } = card
		const known = this.indexes.find(packageId)
		if (known?.publicKey === card.publicKey && known.url === card.indexUrl) {
			this.lib.run("DELETE FROM offers WHERE package_id = ?", packageId)
			return { packageId, name, registered: true }
		}
		this.lib.run(
			`INSERT INTO offers (package_id, card, item_id, item_name, shop, created_at) VALUES (?, ?, ?, ?, ?, ?) ON CONFLICT DO UPDATE SET card = excluded.card, item_id = excluded.item_id, item_name = excluded.item_name, shop = excluded.shop`,
			packageId,
			JSON.stringify(card),
			item?.itemId ?? null,
			item?.name ?? null,
			item?.shop ?? null,
			now(),
		)
		return { packageId, name, registered: false }
	}

	private row(packageId: string): Pending {
		const row = this.lib.one("SELECT * FROM offers WHERE package_id = ?", packageId)
		if (!row) throw new UserError("確認対象の .avatance が見つかりません。", 404)
		return toOffer(row)
	}

	list(): Offer[] {
		return this.lib.all("SELECT * FROM offers ORDER BY created_at").map((row) => {
			const { card, itemId, itemName, shop } = toOffer(row)
			const known = this.indexes.find(card.packageId)
			return {
				packageId: card.packageId,
				name: card.name,
				author: card.author,
				url: card.indexUrl,
				host: new URL(card.indexUrl).host,
				fingerprint: fingerprint(card.publicKey),
				item: itemId ? { name: itemName ?? "", shop: shop ?? "" } : null,
				before: known && { url: known.url, fingerprint: fingerprint(known.publicKey) },
				conflict: this.conflict(card.packageId),
			}
		})
	}

	private conflict(packageId: string): string | null {
		if (isLocalName(packageId)) return "この PC 内での管理用の ID のため、登録は不可能です。"
		return this.lib.claimed(packageId)
	}

	async check(packageId: string): Promise<OfferCheck> {
		const { card, itemId } = this.row(packageId)
		const payload = await this.indexes.read({ packageId, url: card.indexUrl, publicKey: card.publicKey })
		return {
			name: payload.name,
			author: payload.author,
			versions: payload.versions.length,
			latest:
				payload.versions
					.map((v) => v.version)
					.sort(compareVersions)
					.at(-1) ?? null,
			sources: this.indexes.find(packageId)
				? []
				: sources(this.lib, {
						packageId,
						hashes: payload.versions.flatMap((v) => v.files.map((f) => f.sha256)),
						itemId: itemId ?? payload.details?.itemId ?? null,
					}),
		}
	}

	async accept(packageId: string, sourceId: string | null = null): Promise<string> {
		const offer = this.row(packageId)
		const source = this.sourceFor(packageId, sourceId)
		const { card } = offer
		const productId = await this.indexes.subscribe(
			{ packageId, url: card.indexUrl, publicKey: card.publicKey },
			(payload) => this.adopt(payload, offer, source),
		)
		this.lib.run("DELETE FROM offers WHERE package_id = ?", packageId)
		return productId
	}

	private sourceFor(packageId: string, sourceId: string | null): Package | null {
		const conflict = this.conflict(packageId)
		if (conflict) throw new UserError(conflict, 409)
		const same = this.lib.one("SELECT id FROM packages WHERE vpm_name = ? AND migrated_to IS NULL", packageId)
		if (same && same.id !== sourceId)
			throw new UserError("パッケージ ID が同じ商品が存在するため、移行が必要です。", 409)
		return sourceId && !this.indexes.find(packageId) ? this.lib.packages.get(sourceId) : null
	}

	private adopt(payload: IndexPayload, { itemId, shop }: Pending, source: Package | null): string {
		const item = itemId ?? payload.details?.itemId ?? null
		const pending = item === null ? undefined : this.unregistered(item)
		const id =
			pending ??
			this.lib.products.create({
				name: payload.name,
				shop: shop || (source && this.lib.products.get(source.productId).shop) || payload.author,
				url: item ? itemUrl(item) : "",
				kind: "indexed",
			})
		if (source) migrate(this.lib, source.id, id)
		else if (item && !pending)
			copyDetails(this.lib, this.lib.one("SELECT id FROM products WHERE booth_item_id = ?", item)?.id, id)
		if (payload.details) applyDetails(this.lib, id, payload.details)
		const latest = payload.versions.toSorted((a, b) => compareVersions(b.version, a.version))[0]
		this.lib.run(
			"UPDATE products SET kind = 'indexed', name = ?, registered = 1, published = ?, deleted_at = NULL WHERE id = ?",
			payload.name,
			Number(latest?.placement !== "assets"),
			id,
		)
		return id
	}

	private unregistered(itemId: string): string | undefined {
		return this.lib.one(
			`SELECT id FROM products d WHERE booth_item_id = ? AND ignored = 0 AND ${PLACEHOLDER}`,
			itemId,
		)?.id
	}

	async decline(packageId: string): Promise<void> {
		const { itemId } = this.row(packageId)
		this.lib.run("DELETE FROM offers WHERE package_id = ?", packageId)
		await this.lib.booth.dropAbandoned(itemId)
	}
}

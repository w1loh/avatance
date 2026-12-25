import {
	avatarDetector,
	type BoothDetails,
	type BoothProduct,
	type DetailsRequest,
	type FileState,
	type ItemState,
	type LibraryRequest,
	type Wanted,
} from "@avatance/shared"
import type { Library } from "."
import type { ExcludedItem, Reveal, SourceFile } from "../../../shared/types"
import { type Row, transaction } from "../db"
import { UserError } from "../errors"
import { now } from "../time"
import { detailsOf } from "./products"
import { AVAILABLE_INDEX, highest, LIVE_RELEASE, releaseLabel, UNSORTED } from "./rules"

export class Booth {
	constructor(private readonly lib: Library) {}

	item(itemId: string | null): Row | undefined {
		return itemId ? this.lib.one("SELECT * FROM booth_items WHERE item_id = ?", itemId) : undefined
	}

	productOf(itemId: string): Row | undefined {
		return this.lib.one("SELECT * FROM products WHERE booth_item_id = ?", itemId)
	}

	async dropAbandoned(itemId: string | null): Promise<void> {
		const row = this.lib.one(
			`SELECT thumbnail FROM booth_items i WHERE item_id = ? AND ignored = 0
      AND NOT EXISTS (SELECT 1 FROM source_files WHERE booth_item_id = i.item_id)
      AND NOT EXISTS (SELECT 1 FROM offers WHERE item_id = i.item_id)
      AND NOT EXISTS (SELECT 1 FROM products WHERE booth_item_id = i.item_id)`,
			itemId,
		)
		if (!row) return
		this.lib.run("DELETE FROM booth_items WHERE item_id = ?", itemId)
		await this.lib.thumbnails.discard(row.thumbnail)
	}

	private upsert(product: BoothProduct): void {
		const found = this.productOf(product.itemId)
		if (found) {
			this.lib.run("UPDATE products SET shop = ? WHERE id = ? AND shop = ''", product.shop, found.id)
			return this.lib.products.markChecked(found.id)
		}
		this.lib.run(
			`INSERT INTO booth_items (item_id, name, shop, checked_at, created_at) VALUES (?1, ?2, ?3, ?4, ?4)
      ON CONFLICT(item_id) DO UPDATE SET name = excluded.name, shop = IIF(shop = '', excluded.shop, shop), checked_at = excluded.checked_at`,
			product.itemId,
			product.name,
			product.shop,
			now(),
		)
	}

	private applyTo(row: Row, shop: string | undefined, details: BoothDetails | null): void {
		if (shop) this.lib.run("UPDATE products SET shop = ? WHERE id = ? AND shop = ''", shop, row.id)
		if (!details || (!details.tags.length && !details.category)) return
		this.lib.run(
			"UPDATE products SET details = ?, category_id = COALESCE(category_id, ?) WHERE id = ?",
			JSON.stringify(details),
			row.details ? null : this.lib.labels.fromBooth(details.category),
			row.id,
		)
		if (details.adult && !row.details) this.lib.run("UPDATE products SET adult = 1 WHERE id = ?", row.id)
		const packages = this.lib.packages.list(row.id).filter((p) => !p.shared)
		if (packages.length === 1 && !packages[0]!.avatars.length && !row.details) {
			const names = this.lib.files.candidates(
				this.lib.one("SELECT * FROM products WHERE id = ?", row.id),
				avatarDetector(this.lib.avatars.list()),
			)
			if (names.length) this.lib.avatars.setPackage(packages[0]!.id, names)
		}
	}

	moveTo(productId: string, itemId: string): void {
		const item = this.item(itemId)
		if (!item) return
		const row = this.lib.one("SELECT * FROM products WHERE id = ?", productId)!
		this.applyTo(row, item.shop, item.details ? detailsOf(item) : null)
		if (!row.thumbnail && item.thumbnail)
			this.lib.run("UPDATE products SET thumbnail = ? WHERE id = ?", item.thumbnail, productId)
		else void this.lib.thumbnails.discard(item.thumbnail)
		this.lib.run("DELETE FROM booth_items WHERE item_id = ?", itemId)
	}

	moveBack(product: Row): boolean {
		if (!product.booth_item_id || product.kind !== "manual") return false
		const thumbnail = product.own_thumbnail ? null : product.thumbnail
		this.lib.run(
			`INSERT INTO booth_items (item_id, name, shop, details, thumbnail, checked_at, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(item_id) DO NOTHING`,
			product.booth_item_id,
			product.name,
			product.shop,
			product.details,
			thumbnail,
			product.checked_at,
			now(),
		)
		return !!thumbnail && this.item(product.booth_item_id)?.thumbnail === thumbnail
	}

	private saved(itemId: string): { productId: string; label: string } | null {
		const own = this.lib
			.all(
				`SELECT d.id product_id, r.label, r.version FROM releases r JOIN packages p ON p.id = r.package_id JOIN products d ON d.id = p.product_id
      WHERE d.booth_item_id = ? AND d.deleted_at IS NULL AND p.shared = 0 AND p.migrated_to IS NULL AND ${LIVE_RELEASE}`,
				itemId,
			)
			.map((r) => ({ productId: r.product_id as string, label: r.label as string, version: r.version as string }))
		const indexed = this.lib
			.all(
				`SELECT d.id product_id, r.version FROM index_releases r JOIN indexes i USING (package_id) JOIN products d ON d.id = i.product_id
      WHERE d.deleted_at IS NULL AND ${AVAILABLE_INDEX} AND (d.booth_item_id = ?1 OR EXISTS
        (SELECT 1 FROM json_each(r.files) j JOIN booth_files b ON b.file_id = j.value->>'fileId' WHERE b.item_id = ?1))`,
				itemId,
			)
			.map((r) => ({ productId: r.product_id as string, label: "", version: r.version as string }))
		const latest = highest([...own, ...indexed])
		return latest ? { productId: latest.productId, label: releaseLabel(latest) } : null
	}

	private unsorted(itemId: string): string[] {
		return this.lib
			.all(
				`SELECT DISTINCT f.hash FROM source_files f WHERE (f.booth_item_id = ?1 OR f.hash IN (SELECT hash FROM booth_files WHERE item_id = ?1))
      AND ${UNSORTED}`,
				itemId,
			)
			.map((r) => r.hash as string)
	}

	state(itemId: string): ItemState | null {
		const saved = this.saved(itemId)
		if (saved) return { state: "saved", label: saved.label }
		return this.unsorted(itemId).length ? { state: "unsorted" } : null
	}

	target(itemId: string): Reveal | null {
		const saved = this.saved(itemId)
		if (saved) return { productId: saved.productId }
		const hashes = this.unsorted(itemId)
		return hashes.length ? { hashes, release: false } : null
	}

	wanted(itemIds: string[]): Wanted[] {
		return itemIds.flatMap((itemId) => {
			const row = this.productOf(itemId) ?? this.item(itemId)
			if (!row || row.ignored) return []
			const thumbnail = !row.thumbnail
			const details = !row.details
			return thumbnail || details ? [{ itemId, thumbnail, details }] : []
		})
	}

	async addDetails(input: DetailsRequest): Promise<Wanted[]> {
		const item = this.item(input.itemId)
		const product = this.productOf(input.itemId)
		const live = !product && item && !item.ignored ? item : undefined
		if (!live && !product) return []
		const { details } = input
		const filled = !!details && (!!details.tags.length || !!details.category)
		transaction(this.lib.db, () => {
			if (live && input.shop)
				this.lib.run(
					"UPDATE booth_items SET shop = ? WHERE item_id = ? AND shop = ''",
					input.shop,
					live.item_id,
				)
			if (live && filled)
				this.lib.run(
					"UPDATE booth_items SET details = ? WHERE item_id = ?",
					JSON.stringify(details),
					live.item_id,
				)
			if (product) this.applyTo(product, input.shop, details ?? null)
		})
		if (input.thumbnail && live && !live.thumbnail) {
			const name = await this.lib.thumbnails.save(input.thumbnail)
			if (
				!this.lib.run(
					"UPDATE booth_items SET thumbnail = ? WHERE item_id = ? AND thumbnail IS NULL",
					name,
					live.item_id,
				)
			)
				await this.lib.thumbnails.remove(name)
		}
		if (input.thumbnail && product && !product.thumbnail) await this.lib.thumbnails.set(product.id, input.thumbnail)
		return this.wanted([input.itemId])
	}

	isIgnored(itemId: string | null): boolean {
		return !!this.item(itemId)?.ignored
	}

	seen(fileId: string, name: string, hash: string, product?: BoothProduct): void {
		if (product) this.upsert(product)
		this.keep(fileId, product?.itemId ?? null, name, hash)
	}

	async import(path: string, fileId: string, product?: BoothProduct, requested = false): Promise<SourceFile | null> {
		const itemId: string | null =
			product?.itemId ??
			this.lib.one("SELECT item_id FROM booth_files WHERE file_id = ?", fileId)?.item_id ??
			null
		if (!requested && this.isIgnored(itemId)) return null
		const name = path.split(/[\\/]/).pop()!
		const file = await this.lib.files.importPath(path, name, itemId)
		transaction(this.lib.db, () => {
			if (product && !this.lib.files.isIndexed(file.hash)) this.upsert(product)
			this.keep(fileId, itemId, name, file.hash)
		})
		return file
	}

	private keep(fileId: string, itemId: string | null, name: string, hash: string): void {
		this.lib.run(
			`INSERT INTO booth_files (file_id, item_id, name, hash, first_seen, is_new) VALUES (?, ?, ?, ?, ?, 0)
      ON CONFLICT(file_id) DO UPDATE SET hash = excluded.hash, is_new = 0, item_id = COALESCE(item_id, excluded.item_id)`,
			fileId,
			itemId,
			name,
			hash,
			now(),
		)
	}

	hasFile(fileId: string): boolean {
		return !!this.lib.one("SELECT 1 FROM booth_files WHERE file_id = ? AND hash IS NOT NULL", fileId)
	}

	seeLibrary(request: LibraryRequest): Record<string, FileState> {
		const states: Record<string, FileState> = {}
		transaction(this.lib.db, () => {
			for (const product of request.products) {
				const seenBefore = !!this.lib.one("SELECT 1 FROM booth_files WHERE item_id = ?", product.itemId)
				for (const file of product.files) {
					this.lib.run(
						`INSERT INTO booth_files (file_id, item_id, name, hash, first_seen, is_new) VALUES (?, ?, ?, NULL, ?, ?)
            ON CONFLICT(file_id) DO UPDATE SET item_id = excluded.item_id, name = excluded.name`,
						file.fileId,
						product.itemId,
						file.name,
						now(),
						Number(seenBefore),
					)
					const row = this.lib.one(
						`SELECT is_new, COALESCE(hash, (SELECT f.hash FROM source_files f WHERE f.booth_item_id = booth_files.item_id AND f.name = booth_files.name)) hash
            FROM booth_files WHERE file_id = ?`,
						file.fileId,
					)!
					states[file.fileId] = row.hash ? "owned" : row.is_new ? "new" : "missing"
				}
				this.lib.run("UPDATE products SET checked_at = ?1 WHERE booth_item_id = ?2", now(), product.itemId)
				this.lib.run("UPDATE booth_items SET checked_at = ?1 WHERE item_id = ?2", now(), product.itemId)
			}
		})
		return states
	}

	excluded(): ExcludedItem[] {
		return this.lib
			.all("SELECT item_id, name, shop FROM booth_items WHERE ignored = 1 ORDER BY name, item_id")
			.map((row) => ({ itemId: row.item_id, name: row.name, shop: row.shop }))
	}

	async include(itemId: string): Promise<void> {
		transaction(this.lib.db, () => {
			this.lib.run("UPDATE booth_items SET ignored = 0 WHERE item_id = ?", itemId)
			this.lib.run("UPDATE source_files SET ignored = 0 WHERE booth_item_id = ?", itemId)
		})
		await this.dropAbandoned(itemId)
	}

	async ignore(itemId: string): Promise<void> {
		const product = this.productOf(itemId)
		if (
			product &&
			(product.kind !== "manual" || this.lib.one("SELECT 1 FROM packages WHERE product_id = ?", product.id))
		)
			throw new UserError("リリースのある商品と、配布インデックスの商品は除外不可です。", 409)
		transaction(this.lib.db, () => {
			this.lib.run(
				`INSERT INTO booth_items (item_id, name, shop, ignored, created_at) VALUES (?, ?, ?, 1, ?)
        ON CONFLICT(item_id) DO UPDATE SET ignored = 1`,
				itemId,
				product?.name ?? "",
				product?.shop ?? "",
				now(),
			)
			this.lib.run("UPDATE source_files SET ignored = 1 WHERE booth_item_id = ?", itemId)
		})
		if (product) await this.lib.products.drop(product.id)
	}
}

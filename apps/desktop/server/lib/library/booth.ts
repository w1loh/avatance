import {
	avatarDetector,
	type BoothProduct,
	type DetailsRequest,
	type FileState,
	type ItemState,
	itemUrl,
	type LibraryRequest,
	type Wanted,
} from "@avatance/shared"
import type { Library } from "."
import type { SourceFile } from "../../../shared/types"
import { transaction } from "../db"
import { UserError } from "../errors"
import { now } from "../time"
import { AVAILABLE_INDEX, highest, LIVE_RELEASE, PLACEHOLDER, releaseLabel, UNSORTED } from "./rules"

export class Booth {
	constructor(private readonly lib: Library) {}

	async dropAbandoned(itemId: string | null): Promise<void> {
		const abandoned = this.lib.all(
			`SELECT id FROM products d WHERE booth_item_id = ? AND ignored = 0 AND ${PLACEHOLDER}
      AND NOT EXISTS (SELECT 1 FROM source_files WHERE booth_item_id = d.booth_item_id)
      AND NOT EXISTS (SELECT 1 FROM offers WHERE item_id = d.booth_item_id)`,
			itemId,
		)
		for (const { id } of abandoned) await this.lib.products.drop(id)
	}

	private upsert(product: BoothProduct): string {
		const found = this.lib.one("SELECT id FROM products WHERE booth_item_id = ?", product.itemId)
		if (found) {
			this.lib.run("UPDATE products SET shop = ? WHERE id = ? AND shop = ''", product.shop, found.id)
			return found.id
		}
		return this.lib.products.create({
			name: product.name,
			shop: product.shop,
			url: itemUrl(product.itemId),
			boothItemId: product.itemId,
			registered: false,
		})
	}

	state(itemId: string): ItemState | null {
		const own = this.lib
			.all(
				`SELECT r.label, r.version FROM releases r JOIN packages p ON p.id = r.package_id JOIN products d ON d.id = p.product_id
      WHERE d.booth_item_id = ? AND d.ignored = 0 AND d.deleted_at IS NULL AND p.shared = 0 AND p.migrated_to IS NULL AND ${LIVE_RELEASE}`,
				itemId,
			)
			.map((r) => ({ label: r.label as string, version: r.version as string }))
		const indexed = this.lib
			.all(
				`SELECT r.version FROM index_releases r JOIN indexes i USING (package_id) JOIN products d ON d.id = i.product_id
      WHERE d.ignored = 0 AND d.deleted_at IS NULL AND ${AVAILABLE_INDEX} AND (d.booth_item_id = ?1 OR EXISTS
        (SELECT 1 FROM json_each(r.files) j JOIN booth_files b ON b.file_id = j.value->>'fileId' WHERE b.item_id = ?1))`,
				itemId,
			)
			.map((r) => ({ label: "", version: r.version as string }))
		const latest = highest([...own, ...indexed])
		if (latest) return { state: "saved", label: releaseLabel(latest) }
		return this.lib.one(
			`SELECT 1 FROM source_files f WHERE (f.booth_item_id = ?1 OR f.hash IN (SELECT hash FROM booth_files WHERE item_id = ?1))
      AND ${UNSORTED}`,
			itemId,
		)
			? { state: "unsorted" }
			: null
	}

	wanted(itemIds: string[]): Wanted[] {
		return itemIds.flatMap((itemId) => {
			const row = this.lib.one(
				"SELECT thumbnail, details FROM products WHERE booth_item_id = ? AND ignored = 0",
				itemId,
			)
			return row && (!row.thumbnail || !row.details)
				? [{ itemId, thumbnail: !row.thumbnail, details: !row.details }]
				: []
		})
	}

	async addDetails(input: DetailsRequest): Promise<Wanted[]> {
		const row = this.lib.one("SELECT * FROM products WHERE booth_item_id = ? AND ignored = 0", input.itemId)
		if (!row) return []
		const { details } = input
		transaction(this.lib.db, () => {
			if (input.shop) this.lib.run("UPDATE products SET shop = ? WHERE id = ? AND shop = ''", input.shop, row.id)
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
		})
		if (input.thumbnail && !row.thumbnail) await this.lib.thumbnails.set(row.id, input.thumbnail)
		return this.wanted([input.itemId])
	}

	isIgnored(itemId: string | null): boolean {
		return !!itemId && !!this.lib.one("SELECT 1 FROM products WHERE booth_item_id = ? AND ignored = 1", itemId)
	}

	seen(fileId: string, name: string, hash: string, product?: BoothProduct): void {
		if (product) this.lib.products.markChecked(this.upsert(product))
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
			if (product && !this.lib.files.isIndexed(file.hash)) this.lib.products.markChecked(this.upsert(product))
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
				this.lib.run("UPDATE products SET checked_at = ? WHERE booth_item_id = ?", now(), product.itemId)
			}
		})
		return states
	}

	ignore(id: string): void {
		const product = this.lib.products.get(id)
		if (!product.boothItemId) throw new UserError("除外の対象は BOOTH の商品のみです。")
		if (this.lib.one("SELECT 1 FROM releases r JOIN packages p ON p.id = r.package_id WHERE p.product_id = ?", id))
			throw new UserError("リリースのある商品は除外不可です。", 409)
		transaction(this.lib.db, () => {
			this.lib.run("UPDATE products SET ignored = 1 WHERE id = ?", id)
			this.lib.run("UPDATE source_files SET ignored = 1 WHERE booth_item_id = ?", product.boothItemId)
		})
	}
}

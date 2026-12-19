import type { Library } from "."
import type { AssetSet, SetItem, SetSummary } from "../../../shared/types"
import { transaction } from "../db"
import { UserError } from "../errors"
import { newId } from "../ids"
import { now } from "../time"

export class Sets {
	constructor(private readonly lib: Library) {}

	list(): SetSummary[] {
		return this.lib
			.all(
				`SELECT s.id, s.name, (SELECT COUNT(*) FROM set_items i JOIN products p ON p.id = i.product_id
          WHERE i.set_id = s.id AND p.deleted_at IS NULL) count FROM sets s ORDER BY s.name`,
			)
			.map((row) => ({ id: row.id, name: row.name, count: row.count }))
	}

	private row(id: string) {
		const row = this.lib.one("SELECT id, name, note FROM sets WHERE id = ?", id)
		if (!row) throw new UserError("セットが見つかりません。", 404)
		return row
	}

	get(id: string): AssetSet {
		const row = this.row(id)
		const items = this.lib
			.all(
				`SELECT i.product_id, i.release_id, i.entries FROM set_items i JOIN products p ON p.id = i.product_id
        WHERE i.set_id = ? AND p.deleted_at IS NULL ORDER BY i.position`,
				id,
			)
			.map((item) => ({
				productId: item.product_id as string,
				releaseId: item.release_id as string | null,
				entries: JSON.parse(item.entries) as string[],
			}))
		return { id: row.id, name: row.name, note: row.note, count: items.length, items }
	}

	create(name: string, items: SetItem[]): string {
		const id = newId()
		transaction(this.lib.db, () => {
			this.lib.run("INSERT INTO sets (id, name, created_at) VALUES (?, ?, ?)", id, name, now())
			this.add(id, items)
		})
		return id
	}

	update(id: string, change: { name?: string; note?: string }): void {
		this.row(id)
		if (change.name !== undefined) this.lib.run("UPDATE sets SET name = ? WHERE id = ?", change.name, id)
		if (change.note !== undefined) this.lib.run("UPDATE sets SET note = ? WHERE id = ?", change.note, id)
	}

	delete(id: string): void {
		this.lib.run("DELETE FROM sets WHERE id = ?", id)
	}

	add(id: string, items: SetItem[]): number {
		this.row(id)
		let position = this.lib.one("SELECT COALESCE(MAX(position), -1) n FROM set_items WHERE set_id = ?", id)!.n
		let added = 0
		for (const item of items) {
			this.lib.products.get(item.productId)
			added += this.lib.run(
				"INSERT OR IGNORE INTO set_items (set_id, product_id, release_id, entries, position) VALUES (?, ?, ?, ?, ?)",
				id,
				item.productId,
				item.releaseId,
				JSON.stringify(item.entries),
				++position,
			)
		}
		return added
	}

	pin(id: string, productId: string, releaseId: string | null): void {
		if (
			!this.lib.run(
				"UPDATE set_items SET release_id = ?, entries = '[]' WHERE set_id = ? AND product_id = ?",
				releaseId,
				id,
				productId,
			)
		)
			throw new UserError("セットの商品が見つかりません。", 404)
	}

	remove(id: string, productId: string): void {
		this.lib.run("DELETE FROM set_items WHERE set_id = ? AND product_id = ?", id, productId)
	}
}

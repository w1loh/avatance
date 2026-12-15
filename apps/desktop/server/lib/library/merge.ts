import type { ItemDetails } from "@avatance/shared"
import type { Library } from "."
import type { Package } from "../../../shared/types"
import { detailsOf } from "./products"

export function copyDetails(lib: Library, from: string | undefined, to: string): void {
	const source = from && lib.one("SELECT * FROM products WHERE id = ?", from)
	if (!source) return
	lib.run(
		"UPDATE products SET details = ?, category_id = ?, adult = ?, thumbnail = ?, own_thumbnail = ? WHERE id = ?",
		source.details,
		source.category_id,
		source.adult,
		lib.thumbnails.copy(source.thumbnail),
		source.own_thumbnail,
		to,
	)
}

export function inherit(lib: Library, source: Package, to: string): void {
	const from = lib.one("SELECT * FROM products WHERE id = ?", source.productId)!
	const target = lib.products.get(to)
	const replace = !target.thumbnail || (from.own_thumbnail && !lib.thumbnails.isOwn(to))
	const copied = replace ? lib.thumbnails.copy(from.thumbnail) : null
	if (copied) {
		lib.run("UPDATE products SET thumbnail = ?, own_thumbnail = ? WHERE id = ?", copied, from.own_thumbnail, to)
		void lib.thumbnails.discard(target.thumbnail)
	}
	lib.run(
		`UPDATE products SET details = COALESCE(details, ?), category_id = COALESCE(category_id, ?), folder_id = COALESCE(folder_id, ?), adult = ?, note = ?, url = ? WHERE id = ?`,
		from.details,
		from.category_id,
		from.folder_id,
		Number(target.adult || from.adult),
		target.note.includes(from.note) ? target.note : [target.note, from.note].filter(Boolean).join("\n\n"),
		target.url || from.url,
		to,
	)
	lib.run("INSERT OR IGNORE INTO product_tags SELECT ?, tag_id FROM product_tags WHERE product_id = ?", to, from.id)
	lib.avatars.setProduct(to, [...lib.avatars.ofProduct(to), ...source.avatars])
}

export function applyDetails(lib: Library, id: string, details: ItemDetails): void {
	const row = lib.one("SELECT details, category_id, adult FROM products WHERE id = ?", id)!
	const known = detailsOf(row)
	lib.run(
		"UPDATE products SET details = ?, category_id = ?, adult = ? WHERE id = ?",
		JSON.stringify({ ...known, tags: [...new Set([...details.tags, ...known.tags])] }),
		row.category_id ?? (details.category ? lib.labels.fromBooth(details.category) : null),
		Number(row.adult || details.adult),
		id,
	)
	lib.avatars.setProduct(id, [...lib.avatars.ofProduct(id), ...details.avatars])
}

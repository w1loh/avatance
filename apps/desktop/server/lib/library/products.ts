import { rm } from "node:fs/promises"
import { type BoothDetails, License, licenseTermLabels } from "@avatance/shared"
import type { Library } from "."
import type { Product, ProductSummary } from "../../../shared/types"
import { type Row, transaction } from "../db"
import { UserError } from "../errors"
import { newId } from "../ids"
import { now } from "../time"
import type { ProductPatch } from "./inputs"
import { AVAILABLE_INDEX, highest, latestRelease, MIGRATED, releaseLabel, TAKES_AVATARS } from "./rules"

export const detailsOf = (row: Row): BoothDetails => {
	const saved = row.details ? JSON.parse(row.details) : {}
	return { category: saved.category ?? "", tags: saved.tags ?? [], options: saved.options ?? [], adult: saved.adult }
}

const grouped = (rows: Row[], key = "product_id") => {
	const map = new Map<string, Row[]>()
	for (const row of rows) {
		const list = map.get(row[key])
		if (list) list.push(row)
		else map.set(row[key], [row])
	}
	return (id: string) => map.get(id) ?? []
}

export interface NewProduct {
	name: string
	shop?: string
	url?: string
	kind?: "manual" | "indexed"
	boothItemId?: string | null
}

export interface BulkEdit {
	patch: Pick<ProductPatch, "folderId" | "published" | "adult" | "categoryId">
	addTags: string[]
	removeTags: string[]
	addAvatars: string[]
	trash?: boolean
}

export class Products {
	constructor(private readonly lib: Library) {}

	private toProduct(row: Row, tags?: string[]): Product {
		return {
			id: row.id,
			kind: row.kind,
			name: row.name,
			shop: row.shop,
			url: row.url,
			boothItemId: row.booth_item_id,
			folderId: row.folder_id,
			note: row.note,
			adult: !!row.adult,
			thumbnail: row.thumbnail,
			published: !!row.published,
			checkedAt: row.checked_at,
			createdAt: row.created_at,
			deletedAt: row.deleted_at,
			tags:
				tags ??
				this.lib
					.all(
						"SELECT t.name FROM product_tags JOIN tags t ON t.id = tag_id WHERE product_id = ? ORDER BY t.name",
						row.id,
					)
					.map((t) => t.name),
			categoryId: row.category_id,
			sourceTags: detailsOf(row).tags,
		}
	}

	get(id: string): Product {
		const row = this.lib.one("SELECT * FROM products WHERE id = ?", id)
		if (!row) throw new UserError("商品が見つかりません。", 404)
		return this.toProduct(row)
	}

	private licenses(): Map<string, string[]> {
		const FROM_FILES = `SELECT f.inspection->'$.license' FROM source_files f WHERE json_type(f.inspection, '$.license') = 'object' AND f.hash IN`
		const rows = this.lib
			.all(`SELECT p.product_id, p.id source, r.version, (${FROM_FILES} (SELECT hash FROM release_files WHERE release_id = r.id) LIMIT 1) license
        FROM releases r JOIN packages p ON p.id = r.package_id WHERE r.state = 'finalized' AND r.deleted_at IS NULL AND p.migrated_to IS NULL
      UNION ALL SELECT i.product_id, r.package_id, r.version, COALESCE(r.license, (${FROM_FILES} (SELECT j.value->>'sha256' FROM json_each(r.files) j) LIMIT 1))
        FROM index_releases r JOIN indexes i USING (package_id) WHERE ${AVAILABLE_INDEX}`)
		type Found = { product_id: string; source: string; version: string; license: string | null }
		const latest = new Map<string, Found>()
		for (const row of rows as Found[]) latest.set(row.source, highest([latest.get(row.source) ?? row, row])!)
		const result = new Map<string, string[]>()
		for (const { product_id, license } of latest.values()) {
			const parsed = license && License.safeParse(JSON.parse(license))
			if (!parsed || !parsed.success) continue
			result.set(product_id, [...new Set([...(result.get(product_id) ?? []), ...licenseTermLabels(parsed.data)])])
		}
		return result
	}

	list(): ProductSummary[] {
		const tags = grouped(
			this.lib.all(
				"SELECT pt.product_id, t.name FROM product_tags pt JOIN tags t ON t.id = pt.tag_id ORDER BY t.name",
			),
		)
		const releases = grouped(
			this.lib.all(`SELECT p.product_id, r.label, r.version, r.state, r.built_error, r.finalized_at, r.deleted_at
        FROM releases r JOIN packages p ON p.id = r.package_id`),
		)
		const indexed = grouped(
			this.lib
				.all(`SELECT i.product_id, r.version, r.alcom FROM index_releases r JOIN indexes i USING (package_id)
        WHERE ${AVAILABLE_INDEX}`),
		)
		const avatars = grouped(
			this.lib
				.all(`SELECT x.product_id, x.name FROM (SELECT p.product_id, v.name FROM package_avatars a JOIN avatars v ON v.id = a.avatar_id JOIN packages p ON p.id = a.package_id
        UNION SELECT product_id, v.name FROM product_avatars JOIN avatars v ON v.id = avatar_id) x JOIN products d ON d.id = x.product_id
        WHERE ${TAKES_AVATARS} ORDER BY 2`),
		)
		const files = grouped(
			this.lib
				.all(`SELECT DISTINCT p.product_id, f.name FROM source_files f JOIN release_files rf USING (hash) JOIN releases r ON r.id = rf.release_id
        JOIN packages p ON p.id = r.package_id WHERE r.deleted_at IS NULL`),
		)
		const packages = grouped(this.lib.all("SELECT product_id FROM packages"))
		const licenses = this.licenses()
		return this.lib
			.all(`SELECT d.* FROM products d WHERE NOT (${MIGRATED}) ORDER BY created_at DESC, rowid DESC`)
			.map((row) => {
				const live = releases(row.id)
					.filter((r) => r.deleted_at === null)
					.map((r) => ({
						label: r.label as string,
						version: r.version as string,
						state: r.state as string,
						deletedAt: null,
						finalizedAt: r.finalized_at as string | null,
						builtError: r.built_error as string | null,
					}))
				const latest = latestRelease(live)
				const top = highest(indexed(row.id) as { version: string; alcom: number }[])
				return {
					...this.toProduct(
						row,
						tags(row.id).map((t) => t.name),
					),
					avatars: avatars(row.id).map((a) => a.name),
					latestLabel: latest ? releaseLabel(latest) : null,
					latestAt: latest?.finalizedAt ?? null,
					files: files(row.id).map((f) => f.name),
					packageCount: packages(row.id).length,
					hasDraft: live.some((r) => r.state === "draft"),
					hasError: top?.alcom === 0 || live.some((r) => r.builtError),
					licenses: licenses.get(row.id) ?? [],
				}
			})
	}

	create(input: NewProduct): string {
		const id = newId()
		this.lib.run(
			"INSERT INTO products (id, kind, name, shop, url, booth_item_id, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)",
			id,
			input.kind ?? "manual",
			input.name,
			input.shop ?? "",
			input.url ?? "",
			input.boothItemId ?? null,
			now(),
		)
		return id
	}

	patch(id: string, { avatars, ...patch }: ProductPatch): void {
		const next = { ...this.get(id), ...patch }
		if (patch.folderId && !this.lib.one("SELECT 1 FROM folders WHERE id = ?", patch.folderId))
			throw new UserError("フォルダが見つかりません。", 404)
		if (patch.categoryId && !this.lib.one("SELECT 1 FROM categories WHERE id = ?", patch.categoryId))
			throw new UserError("種類が見つかりません。", 404)
		transaction(this.lib.db, () => {
			if (avatars && next.kind === "indexed") this.lib.avatars.setProduct(id, avatars)
			this.lib.run(
				"UPDATE products SET name = ?, shop = ?, url = ?, folder_id = ?, note = ?, adult = ?, published = ?, category_id = ? WHERE id = ?",
				next.name,
				next.shop,
				next.url,
				next.folderId,
				next.note,
				Number(next.adult),
				Number(next.published),
				next.categoryId,
				id,
			)
			if (patch.tags) this.setTags(id, patch.tags)
		})
	}

	private setTags(id: string, tags: string[]): void {
		this.lib.run("DELETE FROM product_tags WHERE product_id = ?", id)
		for (const tag of new Set(tags))
			this.lib.run(
				"INSERT INTO product_tags (product_id, tag_id) VALUES (?, ?)",
				id,
				this.lib.one("SELECT id FROM tags WHERE name = ?", tag)?.id ?? this.lib.labels.add("tags", tag),
			)
	}

	bulk(ids: string[], { patch, addTags, removeTags, addAvatars, trash }: BulkEdit): void {
		const edits = Object.values(patch).some((v) => v !== undefined)
		transaction(this.lib.db, () => {
			for (const id of ids) {
				const tags =
					addTags.length || removeTags.length
						? [...this.get(id).tags.filter((tag) => !removeTags.includes(tag)), ...addTags]
						: undefined
				if (edits || tags) this.patch(id, { ...patch, ...(tags && { tags }) })
				if (addAvatars.length) this.lib.avatars.add(id, addAvatars)
				if (trash !== undefined) this.trash(id, trash)
			}
		})
	}

	markChecked(id: string): void {
		this.lib.run("UPDATE products SET checked_at = ? WHERE id = ?", now(), this.get(id).id)
	}

	countStale(before: string): number {
		return this.lib.one(
			`SELECT COUNT(*) n FROM products d WHERE kind = 'manual' AND deleted_at IS NULL
      AND NOT (${MIGRATED}) AND COALESCE(checked_at, created_at) < ?`,
			before,
		)!.n
	}

	trash(id: string, trashed: boolean): void {
		this.lib.run("UPDATE products SET deleted_at = ? WHERE id = ?", trashed ? now() : null, this.get(id).id)
	}

	async drop(id: string): Promise<void> {
		const row = this.lib.one("SELECT * FROM products WHERE id = ?", id)
		if (!row) return
		const handedBack = transaction(this.lib.db, () => {
			const moved = this.lib.booth.moveBack(row)
			this.lib.run("DELETE FROM products WHERE id = ?", id)
			return moved
		})
		if (!handedBack) await this.lib.thumbnails.discard(row.thumbnail)
		await this.lib.booth.dropAbandoned(row.booth_item_id)
	}

	async purge(id: string): Promise<void> {
		const product = this.get(id)
		if (!product.deletedAt) throw new UserError("先にゴミ箱へ移動してください。", 409)
		const shared = this.lib.all("SELECT id FROM packages WHERE product_id = ? AND shared = 1", id)
		if (
			this.lib.packages.inUse(
				shared.map((p) => p.id as string),
				{ productId: id },
			)
		)
			throw new UserError("ほかの商品が、この商品の共有パッケージを使用しています。", 409)
		const releases = this.lib.all(
			"SELECT r.id FROM releases r JOIN packages p ON p.id = r.package_id WHERE p.product_id = ?",
			id,
		)
		const files = this.lib.all(
			`SELECT DISTINCT rf.hash FROM release_files rf JOIN releases r ON r.id = rf.release_id
      JOIN packages p ON p.id = r.package_id WHERE p.product_id = ?`,
			id,
		)
		await this.drop(id)
		for (const release of releases) await rm(this.lib.store.builtPath(release.id), { force: true })
		const orphans = this.lib.files.unreferenced(files.map((f) => f.hash as string))
		for (const hash of orphans) await this.lib.files.delete(hash)
	}
}

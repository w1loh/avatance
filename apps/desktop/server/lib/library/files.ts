import type { Readable } from "node:stream"
import { avatarDetector, guessName, itemUrl, nameKey } from "@avatance/shared"
import type { Library } from "."
import {
	type BoothSuggestion,
	type Inspection,
	MAIN_PACKAGE,
	type SourceFile,
	type Suggestion,
} from "../../../shared/types"
import { type Row, transaction } from "../db"
import { UserError } from "../errors"
import { inspectFile } from "../inspect"
import { now } from "../time"
import { detailsOf } from "./products"
import { INDEXED_HASHES, MIGRATED, UNSORTED } from "./rules"

export class Files {
	readonly onFile = new Set<(hash: string) => void>()
	private readonly inspecting = new Set<string>()

	constructor(private readonly lib: Library) {}

	async importStream(source: Readable, name: string, boothItemId: string | null = null): Promise<SourceFile> {
		return this.register(await this.lib.store.add(source), name, boothItemId)
	}

	async importPath(path: string, name: string, boothItemId: string | null = null): Promise<SourceFile> {
		return this.register(await this.lib.store.addFile(path), name, boothItemId)
	}

	private async register(
		{ hash, size }: { hash: string; size: number },
		rawName: string,
		boothItemId: string | null,
	): Promise<SourceFile> {
		const name = rawName.split(/[\\/]/).pop()!.slice(0, 300) || "file"
		if (!this.lib.one("SELECT 1 FROM source_files WHERE hash = ?", hash)) {
			const mark = `inspecting:${hash}`
			const stopped = !this.inspecting.has(hash) && this.lib.setting(mark)
			this.inspecting.add(hash)
			this.lib.setSetting(mark, "1")
			const inspection: Inspection = stopped
				? {
						type: "other",
						unityPackages: [],
						vpm: null,
						docs: [],
						license: null,
						suggestedKind: "archive",
						error: "前回、内容の確認中にアプリが終了しました。削除して再度追加すると、もう一度確認します。",
					}
				: await inspectFile(this.lib.store.blobPath(hash), name, hash)
			this.inspecting.delete(hash)
			this.lib.setSetting(mark, null)
			this.lib.run(
				"INSERT OR IGNORE INTO source_files (hash, name, size, booth_item_id, inspection, created_at) VALUES (?, ?, ?, ?, ?, ?)",
				hash,
				name,
				size,
				boothItemId,
				JSON.stringify(inspection),
				now(),
			)
		}
		if (boothItemId)
			this.lib.run(
				"UPDATE source_files SET booth_item_id = COALESCE(booth_item_id, ?) WHERE hash = ?",
				boothItemId,
				hash,
			)
		for (const listener of this.onFile) listener(hash)
		return this.get(hash)
	}

	private toFile(row: Row): SourceFile {
		return {
			hash: row.hash,
			name: row.name,
			size: row.size,
			boothItemId: row.booth_item_id,
			ignored: !!row.ignored,
			createdAt: row.created_at,
			inspection: JSON.parse(row.inspection),
		}
	}

	get(hash: string): SourceFile {
		const row = this.lib.one("SELECT * FROM source_files WHERE hash = ?", hash)
		if (!row) throw new UserError("ファイルが見つかりません。", 404)
		return this.toFile(row)
	}

	inbox(): (SourceFile & { suggestion: Suggestion })[] {
		const products = this.lib.all(
			`SELECT id, name, booth_item_id, category_id, details FROM products d WHERE deleted_at IS NULL AND kind = 'manual' AND NOT (${MIGRATED})`,
		)
		const byId = new Map(products.map((p) => [p.id, p]))
		const byItem = new Map(products.map((p) => [p.booth_item_id, p]))
		const byName = new Map(products.map((p) => [nameKey(p.name), p] as const).reverse())
		const known = new Map(
			this.lib
				.all(`SELECT DISTINCT f.name, r.package_id, p.product_id FROM release_files rf
      JOIN source_files f USING (hash) JOIN releases r ON r.id = rf.release_id JOIN packages p ON p.id = r.package_id WHERE p.shared = 0 AND p.migrated_to IS NULL`)
				.map(
					(row) =>
						[
							nameKey(guessName(row.name).base),
							{ productId: row.product_id as string, packageId: row.package_id as string },
						] as const,
				)
				.reverse(),
		)
		const packages = new Map<string, { name: string; avatars: string[] }>()
		for (const row of this.lib.all(`SELECT p.id, p.name, v.name avatar FROM packages p
      LEFT JOIN package_avatars a ON a.package_id = p.id LEFT JOIN avatars v ON v.id = a.avatar_id
      WHERE p.shared = 0 AND p.migrated_to IS NULL ORDER BY v.name`)) {
			const pkg = packages.get(row.id) ?? { name: row.name as string, avatars: [] as string[] }
			if (row.avatar) pkg.avatars.push(row.avatar)
			packages.set(row.id, pkg)
		}
		const rows = this.lib.all(`SELECT * FROM source_files f WHERE ${UNSORTED} ORDER BY created_at DESC, name`)
		const items = new Map(
			this.lib
				.all(`SELECT name, MIN(item_id) item_id FROM booth_files
      WHERE name IN (SELECT name FROM source_files f WHERE ${UNSORTED}) GROUP BY name HAVING COUNT(DISTINCT item_id) = 1`)
				.map((row) => [row.name as string, row.item_id as string]),
		)
		const boothItems = new Map(
			this.lib
				.all(
					"SELECT * FROM booth_items i WHERE ignored = 0 AND NOT EXISTS (SELECT 1 FROM products WHERE booth_item_id = i.item_id)",
				)
				.map((row) => [row.item_id as string, this.boothRow(row)] as const),
		)
		const detect = avatarDetector(this.lib.avatars.list())
		const takesAvatars = this.lib.labels.avatarRule()
		const candidates = new Map<string, string[]>()
		const candidatesOf = (product: Row | undefined) => {
			if (!product) return []
			let found = candidates.get(product.id)
			if (!found) candidates.set(product.id, (found = this.candidates(product, detect, takesAvatars)))
			return found
		}
		return rows.map((row) => {
			const file = this.toFile(row)
			const guess = guessName(file.name)
			const key = nameKey(guess.base)
			const same = known.get(key)
			const itemId = file.boothItemId ?? items.get(file.name) ?? null
			const product = (itemId && byItem.get(itemId)) || (same && byId.get(same.productId)) || byName.get(key)
			const item = product ? undefined : boothItems.get(itemId ?? "")
			const candidates = candidatesOf(product ?? item?.row)
			const takes = takesAvatars((product ?? item?.row)?.category_id ?? null)
			const named = takes ? detect([file.name.replace(/\.[a-z0-9]+$/i, "")]) : []
			const existing = same && same.productId === product?.id ? packages.get(same.packageId) : undefined
			return {
				...file,
				suggestion: {
					avatars: !takes
						? []
						: existing?.avatars.length
							? existing.avatars
							: named.length
								? named
								: candidates,
					packageName:
						existing?.name ??
						(named.length === 1 && candidates.length > 1 ? `${named[0]}用` : MAIN_PACKAGE),
					productId: product?.id ?? null,
					booth: item?.booth ?? null,
					packageId: existing ? same!.packageId : null,
					name: product?.name ?? item?.row.name ?? guess.base,
					label: guess.label ?? "",
					version: file.inspection.vpm?.version ?? guess.version ?? "",
				},
			}
		})
	}

	private boothRow(row: Row): { row: Row; booth: BoothSuggestion } {
		const details = detailsOf(row)
		const categoryId = this.lib.labels.fromBooth(details.category)
		return {
			row: { ...row, id: `booth:${row.item_id}`, category_id: categoryId },
			booth: {
				itemId: row.item_id,
				shop: row.shop,
				url: itemUrl(row.item_id),
				thumbnail: row.thumbnail,
				categoryId,
				tags: details.tags,
				adult: !!details.adult,
			},
		}
	}

	candidates(
		product: Row | undefined,
		detect: (texts: string[]) => string[],
		takesAvatars = this.lib.labels.avatarRule(),
	): string[] {
		if (!product || !takesAvatars(product.category_id)) return []
		const { tags, options } = detailsOf(product)
		return detect([product.name, ...tags, ...options])
	}

	isUnsorted(hash: string): boolean {
		return !!this.lib.one(`SELECT 1 FROM source_files f WHERE f.hash = ? AND ${UNSORTED}`, hash)
	}

	isIndexed(hash: string): boolean {
		return !!this.lib.one(`SELECT 1 WHERE ? IN (${INDEXED_HASHES})`, hash)
	}

	inUse(hash: string): boolean {
		return !!this.lib.one("SELECT 1 FROM release_files WHERE hash = ?", hash) || this.isIndexed(hash)
	}

	unreferenced(hashes: string[]): string[] {
		return this.lib
			.all(
				`SELECT value FROM json_each(?) WHERE NOT EXISTS (SELECT 1 FROM release_files WHERE hash = value)
        AND value NOT IN (${INDEXED_HASHES})`,
				JSON.stringify(hashes),
			)
			.map((row) => row.value as string)
	}

	setIgnored(hash: string, ignored: boolean): void {
		this.lib.run("UPDATE source_files SET ignored = ? WHERE hash = ?", Number(ignored), this.get(hash).hash)
	}

	async delete(hash: string): Promise<void> {
		const file = this.get(hash)
		if (this.inUse(hash)) throw new UserError("リリースで使用中のため、削除は不可能です。", 409)
		transaction(this.lib.db, () => {
			this.lib.run("UPDATE booth_files SET hash = NULL WHERE hash = ?", hash)
			this.lib.run("DELETE FROM source_files WHERE hash = ?", hash)
		})
		await this.lib.store.remove(hash)
		await this.lib.booth.dropAbandoned(file.boothItemId)
	}
}

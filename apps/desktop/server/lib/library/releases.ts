import { rm } from "node:fs/promises"
import { compareVersions, isPlainVersion, nextPatch } from "@avatance/shared"
import type { Library } from "."
import type { Release } from "../../../shared/types"
import { type Row, transaction } from "../db"
import { UserError } from "../errors"
import { newId } from "../ids"
import { ProgressLog } from "../progress"
import { now } from "../time"
import type { Built } from "./builder"
import { DraftInput, type DraftProduct } from "./inputs"

export class Releases {
	readonly progress = new Map<string, ProgressLog>()

	constructor(private readonly lib: Library) {}

	toRelease(row: Row): Release {
		return {
			id: row.id,
			packageId: row.package_id,
			label: row.label,
			version: row.version,
			state: row.state,
			revision: row.revision,
			deps: JSON.parse(row.deps),
			builtSha256: row.built_sha256,
			builtError: row.built_error,
			createdAt: row.created_at,
			finalizedAt: row.finalized_at,
			deletedAt: row.deleted_at,
			files: this.lib
				.all(
					`SELECT rf.kind, rf.entries, f.hash, f.name, f.size, f.inspection FROM release_files rf
        JOIN source_files f USING (hash) WHERE rf.release_id = ? ORDER BY rf.position`,
					row.id,
				)
				.map((f) => ({
					hash: f.hash,
					kind: f.kind,
					entries: f.entries ? JSON.parse(f.entries) : null,
					name: f.name,
					size: f.size,
					inspection: JSON.parse(f.inspection),
				})),
		}
	}

	get(id: string): Release {
		const row = this.lib.one("SELECT * FROM releases WHERE id = ?", id)
		if (!row) throw new UserError("リリースが見つかりません。", 404)
		return this.toRelease(row)
	}

	private createProduct(product: DraftProduct): string {
		const { name, shop, url, boothItemId, ...edits } = product
		const owner = boothItemId ? this.lib.booth.productOf(boothItemId) : undefined
		if (owner)
			throw new UserError(
				owner.kind !== "manual"
					? "この BOOTH の商品は、配布インデックスで登録済みです。"
					: owner.deleted_at
						? "この BOOTH の商品はゴミ箱にあります。復元してから選択してください。"
						: "この BOOTH の商品はすでに登録されています。登録済みの商品を選択してください。",
				409,
			)
		const id = this.lib.products.create({ name, shop, url, boothItemId })
		if (boothItemId) this.lib.booth.moveTo(id, boothItemId)
		if (Object.keys(edits).length) this.lib.products.patch(id, edits)
		return id
	}

	saveDraft(raw: DraftInput): string {
		const input = DraftInput.parse(raw)
		return transaction(this.lib.db, () => {
			const existing = input.releaseId ? this.get(input.releaseId) : null
			if (existing && existing.state !== "draft")
				throw new UserError("確定済みのリリースは編集不可です。改訂を作成してください。", 409)
			const productId = input.productId ?? (input.product ? this.createProduct(input.product) : null)
			if (!productId) throw new UserError("商品を選択するか、商品名を入力してください。")
			if (this.lib.products.get(productId).kind !== "manual")
				throw new UserError("インデックス管理の商品にはリリースの手動追加が不可能です。", 409)
			let packageId = input.packageId
			if (packageId && this.lib.packages.get(packageId).productId !== productId)
				throw new UserError("選択した商品のパッケージではありません。")
			packageId ??=
				(this.lib.one(
					"SELECT id FROM packages WHERE product_id = ? AND name = ? AND shared = 0 AND migrated_to IS NULL",
					productId,
					input.packageName,
				)?.id as string | undefined) ?? this.lib.packages.create(productId, input.packageName)
			this.lib.avatars.setPackage(packageId, input.avatars)
			const deps = JSON.stringify(input.deps)
			const id = existing?.id ?? newId()
			if (existing) {
				this.lib.run(
					"UPDATE releases SET package_id = ?, label = ?, version = ?, deps = ? WHERE id = ?",
					packageId,
					input.label,
					input.version,
					deps,
					id,
				)
			} else {
				this.lib.run(
					"INSERT INTO releases (id, package_id, label, version, state, deps, created_at) VALUES (?, ?, ?, ?, 'draft', ?, ?)",
					id,
					packageId,
					input.label,
					input.version,
					deps,
					now(),
				)
			}
			this.lib.run("DELETE FROM release_files WHERE release_id = ?", id)
			input.files.forEach((file, i) => this.addFile(id, file, i))
			return id
		})
	}

	addFile(
		releaseId: string,
		file: { hash: string; kind: string; entries?: string[] | null },
		position: number,
	): void {
		this.lib.run(
			"INSERT INTO release_files (release_id, hash, kind, entries, position) VALUES (?, ?, ?, ?, ?)",
			releaseId,
			this.lib.files.get(file.hash).hash,
			file.kind,
			file.entries ? JSON.stringify(file.entries) : null,
			position,
		)
	}

	async finalize(id: string, allowUnbuilt = false): Promise<{ warnings: string[] }> {
		const release = this.get(id)
		if (release.state !== "draft") throw new UserError("すでに確定済みです。", 409)
		if (!release.files.length && !Object.keys(release.deps).length) throw new UserError("ファイルがありません。")
		const pkg = this.lib.packages.get(release.packageId)
		const isVpm = release.files.some((f) => f.kind === "unity" && f.inspection.vpm)
		if (!isPlainVersion(release.version) && !isVpm)
			throw new UserError("バージョンは 1.2.0 の形式で入力してください。")
		const others = pkg.releases.filter((r) => r.state === "finalized")
		if (others.some((r) => r.version === release.version))
			throw new UserError(`バージョン ${release.version} はすでに存在します。`, 409)
		const warnings = others.some((r) => !r.deletedAt && compareVersions(r.version, release.version) > 0)
			? ["より新しいバージョンがすでに存在します。"]
			: []

		let built: Built | null = null
		let reason: string | null = null
		const progress = new ProgressLog()
		this.progress.set(id, progress)
		try {
			built = await this.lib.builder.build(release, pkg, progress)
		} catch (error) {
			if (!(error instanceof UserError)) throw error
			reason = error.message
			if (!allowUnbuilt) throw new UserError(reason, 422, { unbuildable: true })
		} finally {
			this.progress.delete(id)
		}
		transaction(this.lib.db, () => {
			const taken = this.lib.one(
				"SELECT 1 FROM releases WHERE package_id = ? AND version = ? AND state = 'finalized'",
				pkg.id,
				release.version,
			)
			if (!taken && built) this.lib.builder.rename(pkg.id, built)
			if (
				taken ||
				!this.lib.run(
					"UPDATE releases SET state = 'finalized', finalized_at = ?, built_sha256 = ?, built_error = ? WHERE id = ? AND state = 'draft'",
					now(),
					built?.hash ?? null,
					reason,
					id,
				)
			)
				throw new UserError(`バージョン ${release.version} はすでに確定されています。`, 409)
		})
		return { warnings }
	}

	revise(id: string): string {
		const release = this.get(id)
		if (release.state !== "finalized") throw new UserError("確定済みのリリースのみ改訂可能です。", 409)
		const version = nextPatch(
			release.version,
			this.lib.packages.get(release.packageId).releases.map((r) => r.version),
		)
		return transaction(this.lib.db, () => {
			const next = newId()
			this.lib.run(
				"INSERT INTO releases (id, package_id, label, version, state, revision, deps, created_at) VALUES (?, ?, ?, ?, 'draft', ?, ?, ?)",
				next,
				release.packageId,
				release.label,
				version,
				release.revision + 1,
				JSON.stringify(release.deps),
				now(),
			)
			release.files.forEach((file, i) => this.addFile(next, file, i))
			return next
		})
	}

	async delete(id: string): Promise<void> {
		const release = this.get(id)
		if (release.state === "finalized" && !release.deletedAt) {
			this.lib.run("UPDATE releases SET deleted_at = ? WHERE id = ?", now(), id)
			return
		}
		const pkg = this.lib.packages.get(release.packageId)
		const last = pkg.releases.length === 1
		if (last && pkg.shared && this.lib.packages.inUse([pkg.id], { releaseId: id }))
			throw new UserError("ほかのリリースが、この共有パッケージを使用しています。", 409)
		const empty = transaction(this.lib.db, () => {
			this.lib.run("DELETE FROM releases WHERE id = ?", id)
			if (!last) return false
			this.lib.run("DELETE FROM packages WHERE id = ?", pkg.id)
			return !!this.lib.one(
				`SELECT 1 FROM products d WHERE id = ? AND (booth_item_id IS NOT NULL OR thumbnail IS NULL) AND own_thumbnail = 0
          AND note = '' AND folder_id IS NULL AND NOT EXISTS (SELECT 1 FROM product_tags WHERE product_id = d.id)
          AND NOT EXISTS (SELECT 1 FROM packages WHERE product_id = d.id)`,
				pkg.productId,
			)
		})
		if (empty) await this.lib.products.drop(pkg.productId)
		await rm(this.lib.store.builtPath(id), { force: true })
	}

	restore(id: string): void {
		this.lib.run("UPDATE releases SET deleted_at = NULL WHERE id = ?", this.get(id).id)
	}
}

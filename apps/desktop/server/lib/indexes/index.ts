import { type IndexPayload, parseDownloadUrl } from "@avatance/shared"
import type { IndexFile } from "../../../shared/types"
import { transaction } from "../db"
import { UserError } from "../errors"
import { sha256 } from "../hash"
import { VpmManifest } from "../inspect"
import type { Library } from "../library"
import { each, PARALLEL } from "../pool"
import { fetchImage, fetchText } from "../remote"
import { now } from "../time"
import { isThumbnail, thumbnailUrl } from "../webp"
import { followIndex, type Load, readIndex, type Source } from "./client"
import { indexOf, indexRelease, listIndexes, publishedIndexes, takeUpdates } from "./queries"

export type { Source } from "./client"
export type { PublishedIndex } from "./queries"

const DAY = 24 * 60 * 60_000

export class Indexes {
	private readonly running = new Map<string, Promise<void>>()

	constructor(
		private readonly lib: Library,
		private readonly load: Load = fetchText,
		private readonly loadImage: (url: string) => Promise<Buffer> = fetchImage,
	) {}

	read(source: Source): Promise<IndexPayload> {
		return readIndex(this.load, source)
	}

	private follow(source: Source, sequence: number): Promise<{ url: string; payload: IndexPayload }> {
		return followIndex(this.load, source, sequence)
	}

	private row(packageId: string) {
		return this.lib.one("SELECT * FROM indexes WHERE package_id = ?", packageId)
	}

	async subscribe(source: Source, productId: (payload: IndexPayload) => string): Promise<string> {
		const { packageId, publicKey } = source
		const known = this.row(packageId)
		const sameKey = known?.public_key === publicKey
		const { url, payload } = await this.follow(source, sameKey ? known.sequence : 0)
		this.checkUrl(url, packageId)
		const id = transaction(this.lib.db, () => {
			const product: string = this.row(packageId)?.product_id ?? productId(payload)
			this.lib.run(
				`INSERT INTO indexes (package_id, product_id, url, public_key, name, author) VALUES (?, ?, ?, ?, ?, ?)
        ON CONFLICT(package_id) DO UPDATE SET public_key = excluded.public_key`,
				packageId,
				product,
				url,
				publicKey,
				payload.name,
				payload.author,
			)
			this.store(url, payload, sameKey)
			this.lib.run("UPDATE index_releases SET notified = 1 WHERE package_id = ?", packageId)
			return product
		})
		await this.updateImage(packageId)
		return id
	}

	private async updateImage(packageId: string): Promise<void> {
		const { product_id: product, url, image, applied_image: applied } = this.row(packageId)!
		if (!image || image === applied || this.lib.thumbnails.isOwn(product)) return
		const data = await this.loadImage(thumbnailUrl(url)).catch(() => null)
		if (
			!data ||
			sha256(data) !== image ||
			!isThumbnail(data) ||
			this.row(packageId)?.image !== image ||
			this.lib.thumbnails.isOwn(product)
		)
			return
		const saved = await this.lib.thumbnails.set(product, `data:image/webp;base64,${data.toString("base64")}`).then(
			() => true,
			() => false,
		)
		if (saved) this.lib.run("UPDATE indexes SET applied_image = ? WHERE package_id = ?", image, packageId)
	}

	private checkUrl(url: string, packageId: string): void {
		if (this.lib.one("SELECT 1 FROM indexes WHERE url = ? AND package_id <> ?", url, packageId))
			throw new UserError("同じ公開先の URL が、別のパッケージで登録されています。", 409)
	}

	refresh(packageId: string): Promise<void> {
		const running = this.running.get(packageId)
		if (running) return running
		const job = this.fetch(packageId).finally(() => this.running.delete(packageId))
		this.running.set(packageId, job)
		return job
	}

	private async fetch(packageId: string): Promise<void> {
		const row = this.row(packageId)
		if (!row) throw new UserError("配布インデックスが見つかりません。", 404)
		try {
			const { url, payload } = await this.follow(
				{ packageId, url: row.url, publicKey: row.public_key },
				row.sequence,
			)
			const current = this.row(packageId)
			if (current?.public_key === row.public_key && current?.url === row.url) {
				this.checkUrl(url, packageId)
				this.store(url, payload, true)
				await this.updateImage(packageId)
			}
		} catch (error) {
			const message = error instanceof UserError ? error.message : "更新に失敗しました。"
			this.lib.run("UPDATE indexes SET error = ?, fetched_at = ? WHERE package_id = ?", message, now(), packageId)
			if (!(error instanceof UserError)) throw error
		}
	}

	async refreshAll(olderThan = 0): Promise<void> {
		const limit = new Date(Date.now() - olderThan).toISOString()
		const ids = this.lib
			.all("SELECT package_id FROM indexes WHERE fetched_at <= ?", limit)
			.map((row) => row.package_id as string)
		await each(ids, PARALLEL, (id) => this.refresh(id).catch((error) => console.error(error)))
	}

	refreshDaily(): Promise<void> {
		return this.refreshAll(DAY)
	}

	private store(url: string, payload: IndexPayload, keepOrder: boolean): void {
		const { packageId, name, author, sequence, versions, details } = payload
		transaction(this.lib.db, () => {
			if (keepOrder && sequence < (this.row(packageId)?.sequence ?? 0)) return
			this.lib.run(
				"UPDATE indexes SET url = ?, name = ?, author = ?, sequence = ?, image = ?, fetched_at = ?, error = NULL WHERE package_id = ?",
				url,
				name,
				author,
				sequence,
				details?.thumbnail ?? null,
				now(),
				packageId,
			)
			this.lib.run("UPDATE index_releases SET removed = 1 WHERE package_id = ?", packageId)
			for (const {
				version,
				description,
				unity,
				dependencies,
				placement = null,
				fingerprint,
				license,
				files: sources,
			} of versions) {
				const files = JSON.stringify(
					sources.map(
						(f) =>
							({
								url: f.url,
								fileId: parseDownloadUrl(f.url)!,
								sha256: f.sha256,
								name: f.filename,
							}) satisfies IndexFile,
					),
				)
				const known = this.lib.one(
					"SELECT files FROM index_releases WHERE package_id = ? AND version = ?",
					packageId,
					version,
				)
				if (known && hashes(known.files) !== hashes(files)) {
					this.lib.run(
						"UPDATE index_releases SET removed = 0, blocked = ? WHERE package_id = ? AND version = ?",
						"公開済みのバージョンの内容が変更されました。販売者に確認してください。",
						packageId,
						version,
					)
					continue
				}
				const manifest = VpmManifest.parse({
					name: packageId,
					version,
					displayName: name,
					description,
					unity,
					author: { name: author },
					vpmDependencies: dependencies,
				})
				this.lib.run(
					`INSERT INTO index_releases (package_id, version, manifest, files, alcom, placement, fingerprint, license) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
          ON CONFLICT DO UPDATE SET manifest = excluded.manifest, files = excluded.files, alcom = excluded.alcom, placement = excluded.placement, fingerprint = excluded.fingerprint, license = excluded.license, removed = 0`,
					packageId,
					version,
					JSON.stringify(manifest),
					files,
					Number(placement !== "assets-only"),
					placement,
					fingerprint ? JSON.stringify(fingerprint) : null,
					license ? JSON.stringify(license) : null,
				)
			}
		})
	}

	async remove(packageId: string): Promise<void> {
		const row = this.row(packageId)
		if (row) await this.lib.products.drop(row.product_id)
	}

	find(packageId: string): Source | null {
		const row = this.row(packageId)
		return row ? { packageId, url: row.url, publicKey: row.public_key } : null
	}

	release(packageId: string, version: string): { name: string; files: IndexFile[] } {
		return indexRelease(this.lib, packageId, version)
	}

	list() {
		return listIndexes(this.lib)
	}

	forProduct(productId: string) {
		return indexOf(this.lib, productId)
	}

	published() {
		return publishedIndexes(this.lib)
	}

	takeUpdates() {
		return takeUpdates(this.lib)
	}
}

const hashes = (files: string): string => (JSON.parse(files) as IndexFile[]).map((f) => f.sha256).join()

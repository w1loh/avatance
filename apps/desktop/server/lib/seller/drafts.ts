import { randomUUID } from "node:crypto"
import { rm } from "node:fs/promises"
import {
	compareVersions,
	downloadUrl,
	isSemver,
	type License,
	parseDownloadUrl,
	parseManageUrl,
} from "@avatance/shared"
import type { z } from "zod"
import type { Seller } from "."
import type { SellerFile, SellerVersion } from "../../../shared/types"
import { assemblePackage } from "../build"
import type { Row } from "../db"
import { UserError } from "../errors"
import { digestOf } from "../hash"
import { newId } from "../ids"
import type { Library } from "../library"
import { each, PARALLEL } from "../pool"
import { now } from "../time"
import { DraftVersion } from "./inputs"

function boothUrl(value: string): string {
	const id = parseManageUrl(value)?.fileId ?? parseDownloadUrl(value)
	return id ? downloadUrl(id) : value
}

export class Drafts {
	private readonly checks = new Map<string, string>()
	private readonly lib: Library

	constructor(private readonly seller: Seller) {
		this.lib = seller.lib
	}

	versions(
		{ id, package_id: packageId }: Row,
		rows = this.lib.all(
			"SELECT * FROM seller_versions WHERE variant_id = ? ORDER BY created_at DESC, rowid DESC",
			id,
		),
	): SellerVersion[] {
		const latest = rows
			.filter((r) => r.state !== "draft")
			.map((r) => r.version as string)
			.sort(compareVersions)
			.at(-1)
		const order = (v: SellerVersion) => (v.state === "draft" ? 0 : 1)
		return rows
			.map((row): SellerVersion => {
				const files = (JSON.parse(row.files) as Omit<SellerFile, "saved">[]).map((f) => ({
					...f,
					saved: this.lib.store.has(f.sha256),
				}))
				const draft = row.state === "draft"
				return {
					id: row.id,
					version: row.version,
					description: row.description,
					deps: JSON.parse(row.deps),
					files,
					state: row.state,
					checking: draft && this.checks.has(row.id),
					createdAt: row.created_at,
					publishedAt: row.published_at,
					unlinked: row.unlinked,
					placement: row.placement,
					license: row.license ? JSON.parse(row.license) : null,
					problems: draft
						? this.problems(
								row,
								files,
								packageId,
								latest,
								rows.some((r) => r.id !== row.id && r.version === row.version),
							)
						: [],
				}
			})
			.sort((a, b) => order(a) - order(b) || (order(a) ? compareVersions(b.version, a.version) : 0))
	}

	private problems(
		row: Row,
		files: SellerFile[],
		packageId: string,
		latest: string | undefined,
		repeated: boolean,
	): string[] {
		const problems: string[] = []
		if (!files.length) problems.push("ファイルが未追加")
		const urls = files.flatMap((f) => f.url || [])
		if (urls.length < files.length) problems.push(`BOOTH の URL が未入力（${files.length - urls.length}件）`)
		if (urls.some((url) => !parseDownloadUrl(url))) problems.push("BOOTH の URL の形式が不正")
		if (new Set(urls).size < urls.length) problems.push("BOOTH の URL が重複")
		if (!row.version) problems.push("バージョンが未入力")
		else if (!isSemver(row.version)) problems.push("バージョンの形式が不正（例: 1.2.0）")
		else if (latest && compareVersions(row.version, latest) <= 0)
			problems.push(`バージョンが公開済みの ${latest} 以下`)
		else if (repeated) problems.push("同じバージョンの下書きが重複")
		if (!files.length) return problems
		const vpm = files
			.map((f) => this.lib.one("SELECT inspection FROM source_files WHERE hash = ?", f.sha256))
			.map((f) => f && JSON.parse(f.inspection).vpm)
			.find(Boolean)
		if (vpm && vpm.name !== packageId) problems.push(`パッケージ ID が ZIP の中の表記（${vpm.name}）と不一致`)
		if (vpm && row.version && vpm.version !== row.version)
			problems.push(`バージョンが ZIP の中の表記（${vpm.version}）と不一致`)
		if (row.checked !== digestOf(files.map((f) => f.sha256))) {
			if (!this.checks.has(row.id)) problems.push("ファイルが未検査")
		} else if (row.error) problems.push(row.error)
		return problems
	}

	save(variantId: string, raw: z.input<typeof DraftVersion>): string {
		const variant = this.seller.find("seller_variants", variantId)
		const input = DraftVersion.parse(raw)
		const itemId = input.files.map((f) => parseManageUrl(f.url)?.itemId).find(Boolean)
		if (itemId)
			this.lib.run(
				"UPDATE seller_items SET booth_item_id = COALESCE(booth_item_id, ?) WHERE id = ?",
				itemId,
				variant.item_id,
			)
		const old = input.id ? this.seller.find("seller_versions", input.id) : null
		if (old && (old.state !== "draft" || old.variant_id !== variantId))
			throw new UserError("公開済みのバージョンは変更不可です。新しいバージョンを追加してください。", 409)
		const linked = new Map<string, string>()
		for (const { files } of this.lib.all("SELECT files FROM seller_versions ORDER BY created_at")) {
			for (const f of JSON.parse(files) as SellerFile[]) if (f.url) linked.set(f.sha256, f.url)
		}
		const before = new Map((old ? (JSON.parse(old.files) as SellerFile[]) : []).map((f) => [f.sha256, f.name]))
		const files = [...new Map(input.files.map((f) => [f.sha256, f])).values()].map(({ sha256, url }) => ({
			sha256,
			name: before.get(sha256) ?? this.lib.files.get(sha256).name,
			url: boothUrl(url) || (before.has(sha256) ? "" : (linked.get(sha256) ?? "")),
		}))
		const id = input.id ?? newId()
		const current: License | null = old?.license ? JSON.parse(old.license) : null
		const license = current && !current.document ? current : this.detectLicense(variantId, id, files)
		this.lib.run(
			`INSERT INTO seller_versions (id, variant_id, version, description, deps, files, placement, license, state, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'draft', ?)
      ON CONFLICT(id) DO UPDATE SET version = excluded.version, description = excluded.description, deps = excluded.deps, files = excluded.files, placement = excluded.placement, license = excluded.license`,
			id,
			variantId,
			input.version,
			input.description,
			JSON.stringify(input.deps),
			JSON.stringify(files),
			input.placement,
			license && JSON.stringify(license),
			now(),
		)
		return id
	}

	private detectLicense(variantId: string, id: string, files: { sha256: string }[]): License | null {
		const bundled = files.map((f) => this.lib.files.get(f.sha256).inspection.license).find((license) => license)
		if (bundled) return bundled
		const previous = this.lib.one(
			"SELECT license FROM seller_versions WHERE variant_id = ? AND id != ? AND license IS NOT NULL ORDER BY created_at DESC LIMIT 1",
			variantId,
			id,
		)
		return previous ? JSON.parse(previous.license) : null
	}

	setLicense(id: string, manual: License | null): void {
		const row = this.seller.find("seller_versions", id)
		if (row.state !== "draft")
			throw new UserError("公開済みのバージョンは変更不可です。新しいバージョンを追加してください。", 409)
		const license = manual ?? this.detectLicense(row.variant_id, id, JSON.parse(row.files))
		this.lib.run("UPDATE seller_versions SET license = ? WHERE id = ?", license && JSON.stringify(license), id)
	}

	async checkAll(): Promise<void> {
		const rows = this.lib.all("SELECT id FROM seller_versions WHERE state = 'draft'")
		await each(rows, PARALLEL, (row) => this.check(row.id))
	}

	private async check(id: string): Promise<void> {
		const row = this.lib.one(
			"SELECT v.*, t.package_id FROM seller_versions v JOIN seller_variants t ON t.id = v.variant_id WHERE v.id = ?",
			id,
		)!
		const hashes = (JSON.parse(row.files) as SellerFile[]).map((f) => f.sha256)
		const checked = digestOf(hashes)
		if (!hashes.length || row.checked === checked || this.checks.get(id) === checked) return
		this.checks.set(id, checked)
		const build = `check-${randomUUID()}`
		let error: string | null = null
		let unlinked: string | null = null
		try {
			if (hashes.some((hash) => !this.lib.store.has(hash)))
				throw new UserError("ファイルが PC 内に存在しないため、再度の追加が必要")
			const inspections = hashes.map((hash) => this.lib.files.get(hash).inspection)
			const broken = inspections.find((i) => i.error)
			if (broken) throw new UserError(broken.error!)
			const vpm = inspections.map((i) => i.vpm).find(Boolean)
			await assemblePackage(this.lib, build, vpm ?? { name: row.package_id, version: "0.0.0" }, hashes)
		} catch (cause) {
			if (cause instanceof UserError && (cause.detail as { unbuildable?: boolean } | undefined)?.unbuildable)
				unlinked = cause.message
			else error = cause instanceof UserError ? cause.message : "ファイルの検査に失敗"
		}
		await rm(this.lib.store.builtPath(build), { force: true })
		if (this.checks.get(id) !== checked) return
		this.checks.delete(id)
		this.lib.run(
			"UPDATE seller_versions SET checked = ?, error = ?, unlinked = ? WHERE id = ?",
			checked,
			error,
			unlinked,
			id,
		)
	}

	remove(id: string): void {
		if (this.seller.find("seller_versions", id).state !== "draft")
			throw new UserError("公開済みのバージョンは削除不可です。「配布を終了」を使用してください。", 409)
		this.lib.run("DELETE FROM seller_versions WHERE id = ?", id)
	}

	withdraw(id: string, withdrawn: boolean): void {
		if (this.seller.find("seller_versions", id).state === "draft")
			throw new UserError("未公開のバージョンです。", 409)
		this.lib.run("UPDATE seller_versions SET state = ? WHERE id = ?", withdrawn ? "withdrawn" : "published", id)
	}
}

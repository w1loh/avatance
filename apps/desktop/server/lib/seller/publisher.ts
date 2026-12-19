import type { AvatanceFile, IndexPayload } from "@avatance/shared"
import type { Seller } from "."
import type { ExportResult, SellerData, SellerItem, SellerVariant } from "../../../shared/types"
import { transaction } from "../db"
import { UserError } from "../errors"
import type { Library } from "../library"
import { type KeyPair, open, seal } from "../signing"
import { type Output, zipFiles } from "../site"
import { now } from "../time"
import { siteFiles } from "./assembly"
import { fingerprints } from "./fingerprints"
import { cardOf, contentDigest, detailsOf, fileName, fullName, imagePath, placesOf, publicVersions } from "./format"
import { urlOf } from "./status"

const pairs = (data: SellerData): { item: SellerItem; variant: SellerVariant }[] =>
	data.items.flatMap((item) => item.variants.map((variant) => ({ item, variant })))

type Prepared = ExportResult["variants"][number] & { digest: string; publicKey: string; save: () => void }

export class Publisher {
	private readonly lib: Library

	constructor(private readonly seller: Seller) {
		this.lib = seller.lib
	}

	async card(id: string): Promise<{ name: string; data: string }> {
		const row = this.seller.find("seller_variants", id)
		const item = this.seller.find("seller_items", row.item_id)
		const profile = this.seller.profile.require()
		const keyId = row.key_id ?? item.key_id ?? this.seller.keys.shopKey()
		if (!keyId) throw new UserError("先に署名鍵を発行してください。", 409)
		const { public_key: publicKey } = this.seller.find("seller_keys", keyId)
		const indexUrl = urlOf(profile, item, row)
		if (!indexUrl) throw new UserError("先に公開 URL を入力してください。", 409)
		const card: AvatanceFile = {
			type: "avatance",
			schemaVersion: 1,
			packageId: row.package_id,
			name: fullName(item.name, row.name),
			author: profile.author,
			indexUrl,
			publicKey,
		}
		this.lib.run(
			"UPDATE seller_variants SET card = ? WHERE id = ?",
			cardOf(row.package_id, indexUrl, publicKey),
			id,
		)
		const name = `${fileName(`${item.name}_${row.name}`)}.avatance`
		return {
			name: `${name}.zip`,
			data: (await zipFiles({ [name]: `${JSON.stringify(card, null, 2)}\n` })).toString("base64"),
		}
	}

	private content(item: SellerItem, variant: SellerVariant, publicKey: string) {
		const { author } = this.seller.profile.require()
		const name = fullName(item.name, variant.name)
		const added = new Set(
			variant.versions.filter((v) => v.state === "draft" && !v.problems.length && !v.checking).map((v) => v.id),
		)
		const versions = variant.versions.map((v) => (added.has(v.id) ? { ...v, state: "published" as const } : v))
		const details = detailsOf(
			this.seller.find("seller_items", item.id),
			this.seller.find("seller_variants", variant.id),
			this.lib.labels.avatarRule("name"),
		)
		return {
			name,
			author,
			added,
			versions,
			details,
			digest: contentDigest({
				packageId: variant.packageId,
				url: variant.url,
				publicKey,
				name,
				author,
				details,
				versions,
			}),
		}
	}

	private async prepare(
		item: SellerItem,
		variant: SellerVariant,
		key: KeyPair,
		output: Output | null,
	): Promise<Prepared> {
		const { name, author, added, versions, details, digest } = this.content(item, variant, key.publicKey)
		const row = this.seller.find("seller_variants", variant.id)
		const places = [
			...placesOf(row).filter((p) => p.url !== variant.url),
			{ url: variant.url, path: `${item.slug}/${variant.slug}/index.json` },
		]
		let sequence = Math.max(Date.now(), row.sequence + 1)
		for (const { path } of places)
			sequence = Math.max(sequence, ((await output?.sequence(path, variant.packageId)) ?? 0) + 1)
		const issuedAt = now()
		const payload: IndexPayload = {
			type: "avatance-index",
			schemaVersion: 1,
			packageId: variant.packageId,
			indexUrl: variant.url,
			sequence,
			issuedAt,
			name,
			author,
			product: item.name,
			variation: variant.name,
			details,
			versions: publicVersions(versions, await fingerprints(this.lib, variant.packageId, versions)),
		}
		const envelopes = Object.fromEntries(
			places.map(({ url }) => [
				url,
				seal(url === variant.url ? payload : { ...payload, indexUrl: url, movedTo: variant.url }, key.secret),
			]),
		)
		open(envelopes[variant.url]!, key.publicKey)
		return {
			id: variant.id,
			name,
			digest,
			publicKey: key.publicKey,
			change: !row.card
				? "first"
				: row.card === cardOf(variant.packageId, variant.url, key.publicKey)
					? "update"
					: "replace",
			save: () => {
				for (const id of added)
					this.lib.run(
						"UPDATE seller_versions SET state = 'published', published_at = ? WHERE id = ?",
						issuedAt,
						id,
					)
				this.lib.run(
					"UPDATE seller_variants SET envelope = ?, digest = ?, sequence = ?, exported_at = ?, places = ?, exported_thumbnail = ? WHERE id = ?",
					JSON.stringify(envelopes),
					digest,
					sequence,
					issuedAt,
					JSON.stringify(places),
					details.thumbnail ?? null,
					variant.id,
				)
			},
		}
	}

	private async sign(
		ids: string[] | undefined,
		output: Output | null,
		data: SellerData,
	): Promise<ExportResult["variants"]> {
		const keys = new Map<string, KeyPair>()
		const prepared: Prepared[] = []
		for (const { item, variant } of pairs(data)) {
			if (ids && !ids.includes(variant.id)) continue
			if (variant.state !== "ready") {
				if (ids && variant.state === "draft")
					throw new UserError(`${fullName(item.name, variant.name)}: ${variant.problems.join("、")}`, 409)
				continue
			}
			const key = keys.get(variant.usedKeyId!) ?? (await this.seller.keys.secret(variant.usedKeyId!))
			keys.set(variant.usedKeyId!, key)
			prepared.push(await this.prepare(item, variant, key, output))
		}
		transaction(this.lib.db, () => {
			for (const { id, name, digest, publicKey, save } of prepared) {
				const latest = this.seller.variant(id)
				if (!latest || this.content(latest.item, latest.variant, publicKey).digest !== digest)
					throw new UserError(`${name}: 書き出し中に内容が変更されました。再度書き出してください。`, 409)
				save()
			}
			this.seller.images.clean()
		})
		return prepared.map(({ id, name, change }) => ({ id, name, change }))
	}

	async export(ids?: string[]): Promise<ExportResult> {
		const output = await this.seller.profile.output()
		const before = this.seller.overview()
		const fresh = pairs(before)
			.filter(({ variant }) => variant.state === "ready" && (!ids || ids.includes(variant.id)))
			.map(({ item, variant }) => `${item.slug}/${variant.slug}/index.json`)
		await output.check([...Object.keys(siteFiles(this.seller, before).files), ...fresh, ...fresh.map(imagePath)])
		const variants = await this.sign(ids, output, before)
		const { files, moved } = siteFiles(this.seller, this.seller.overview())
		const pageKept = await output.write(files)
		const hosted = this.seller.hosting.ready()
			? await this.seller.hosting.deploy(files).then(
					() => ({ ok: true, message: null }),
					(error) => ({
						ok: false,
						message: error instanceof UserError ? error.message : "Cloudflare への公開に失敗しました。",
					}),
				)
			: null
		return { variants, folder: output.root, pageKept, moved: Object.keys(moved).length, hosted }
	}

	async archive(moved: boolean): Promise<Buffer> {
		if (!moved) await this.sign(undefined, null, this.seller.overview())
		const files = siteFiles(this.seller, this.seller.overview())[moved ? "moved" : "files"]
		if (!Object.keys(files).some((path) => path.endsWith(".json")))
			throw new UserError("書き出し可能なバリエーションがありません。", 409)
		return zipFiles(files)
	}
}

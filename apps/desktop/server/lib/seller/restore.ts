import type { IndexPayload } from "@avatance/shared"
import type { Seller } from "."
import { transaction } from "../db"
import { sha256 } from "../hash"
import { newId } from "../ids"
import { open } from "../signing"
import { now } from "../time"
import { isThumbnail } from "../webp"
import { cardOf, contentDigest, detailsOf, fullName, imagePath } from "./format"

export async function restore(seller: Seller): Promise<{ restored: number; skipped: number }> {
	const { lib } = seller
	const takesAvatars = lib.labels.avatarRule("name")
	const { url: base, author } = seller.profile.require()
	const output = await seller.profile.output()
	const keys = lib.all("SELECT id, public_key FROM seller_keys")
	let restored = 0
	let skipped = 0
	for (const [path, text] of await output.indexes()) {
		let payload: IndexPayload | undefined
		const key = keys.find((k) => {
			try {
				payload = open(text, k.public_key)
				return true
			} catch {
				return false
			}
		})
		const [itemSlug, slug] = path.split("/") as [string, string]
		if (
			!key ||
			!payload ||
			payload.movedTo ||
			lib.one(
				"SELECT 1 FROM seller_variants v JOIN seller_items i ON i.id = v.item_id WHERE v.package_id = ? OR (i.slug = ? AND v.slug = ?)",
				payload.packageId,
				itemSlug,
				slug,
			)
		) {
			skipped++
			continue
		}
		const {
			packageId,
			indexUrl,
			sequence,
			issuedAt,
			versions,
			name,
			product = name,
			variation = name,
			details,
		} = payload
		const found = details?.thumbnail ? await output.image(imagePath(path)) : null
		const image = found && isThumbnail(found) && sha256(found) === details!.thumbnail ? found : null
		transaction(lib.db, () => {
			const thumbnail = seller.images.save(image)
			lib.run(
				"INSERT OR IGNORE INTO seller_items (id, name, slug, booth_item_id, category, tags, adult, thumbnail, license, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
				newId(),
				product,
				itemSlug,
				details?.itemId ?? null,
				details?.category ?? "",
				JSON.stringify(details?.tags ?? []),
				Number(details?.adult ?? false),
				thumbnail,
				details?.license ? JSON.stringify(details.license) : null,
				now(),
			)
			const item = lib.one("SELECT * FROM seller_items WHERE slug = ?", itemSlug)!
			const id = newId()
			lib.run(
				"INSERT INTO seller_variants (id, item_id, name, slug, package_id, url, key_id, envelope, sequence, exported_at, card, places, avatars, exported_thumbnail, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
				id,
				item.id,
				variation,
				slug,
				packageId,
				indexUrl === `${base}${path}` ? null : indexUrl,
				key.id === (item.key_id ?? seller.keys.shopKey()) ? null : key.id,
				JSON.stringify({ [indexUrl]: text }),
				sequence,
				issuedAt,
				cardOf(packageId, indexUrl, key.public_key),
				JSON.stringify([{ url: indexUrl, path }]),
				JSON.stringify(details?.avatars ?? []),
				thumbnail,
				now(),
			)
			for (const v of versions) {
				lib.run(
					"INSERT INTO seller_versions (id, variant_id, version, description, deps, files, state, placement, created_at, published_at) VALUES (?, ?, ?, ?, ?, ?, 'published', ?, ?, ?)",
					newId(),
					id,
					v.version,
					v.description,
					JSON.stringify(v.dependencies),
					JSON.stringify(v.files.map((f) => ({ sha256: f.sha256, name: f.filename, url: f.url }))),
					v.placement ?? null,
					issuedAt,
					issuedAt,
				)
			}
			lib.run(
				"UPDATE seller_variants SET digest = ? WHERE id = ?",
				contentDigest({
					packageId,
					url: indexUrl,
					publicKey: key.public_key,
					name: fullName(item.name, variation),
					author,
					details: detailsOf(item, seller.find("seller_variants", id), takesAvatars),
					versions: seller.drafts.versions({ id, package_id: packageId }),
				}),
				id,
			)
		})
		restored++
	}
	return { restored, skipped }
}

import type { Seller } from "."
import type { SellerData } from "../../../shared/types"
import { type Files, indexPage } from "../site"
import { imagePath, placesOf, publicVersions } from "./format"

export function siteFiles(seller: Seller, data: SellerData): { files: Files; moved: Record<string, string> } {
	const profile = seller.profile.require()
	const rows = new Map(
		seller.lib
			.all("SELECT * FROM seller_variants WHERE envelope IS NOT NULL")
			.map((row) => [row.id as string, row]),
	)
	const files: Files = {}
	const moved: Record<string, string> = {}
	const listed = []
	for (const item of data.items) {
		const variants = []
		for (const variant of item.variants) {
			const row = rows.get(variant.id)
			if (!row) continue
			const envelopes: Record<string, string> = JSON.parse(row.envelope)
			const places = placesOf(row)
			for (const { url, path } of places.slice(0, -1))
				if (envelopes[url])
					(profile.url && url.startsWith(profile.url) ? files : moved)[path] ??= envelopes[url]
			const { url, path } = places.at(-1)!
			files[path] = envelopes[url]!
			const image = row.exported_thumbnail && seller.images.get(row.exported_thumbnail)
			if (image) files[imagePath(path)] = image
			const { version } = publicVersions(variant.versions)[0] ?? {}
			if (version) variants.push({ name: variant.name, path, version })
		}
		if (variants.length) listed.push({ name: item.name, variants })
	}
	if (data.page) files["index.html"] = indexPage(profile, listed)
	return { files, moved }
}

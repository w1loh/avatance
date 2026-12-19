import type { SellerProfile, SellerVariant, SellerVersion } from "../../../shared/types"
import type { Row } from "../db"
import { cardOf, contentDigest, detailsOf, fullName, placesOf } from "./format"

export const urlOf = (profile: SellerProfile | null, item: Row, row: Row): string | null =>
	row.url ?? (profile?.url ? `${profile.url}${item.slug}/${row.slug}/index.json` : null)

export interface VariantSource {
	profile: SellerProfile | null
	item: Row
	row: Row
	versions: SellerVersion[]
	shopKeyId: string | null
	keys: Map<string, Row>
	takesAvatars: (category: string) => boolean
}

export function variantOf({
	profile,
	item,
	row,
	versions,
	shopKeyId,
	keys,
	takesAvatars,
}: VariantSource): SellerVariant {
	const usedKeyId: string | null = row.key_id ?? item.key_id ?? shopKeyId
	const key = usedKeyId ? keys.get(usedKeyId) : undefined
	const url = urlOf(profile, item, row)
	const drafts = versions.filter((v) => v.state === "draft")
	const problems = [
		...(url ? [] : ["公開 URL が未入力"]),
		...(key ? (key.backed_up_at ? [] : ["鍵のバックアップが未作成"]) : ["署名鍵が未設定"]),
	]
	const changed =
		drafts.some((v) => !v.problems.length && !v.checking) ||
		(!!key &&
			!!url &&
			versions.some((v) => v.state !== "draft") &&
			contentDigest({
				packageId: row.package_id,
				url,
				publicKey: key.public_key,
				name: fullName(item.name, row.name),
				author: profile?.author ?? "",
				details: detailsOf(item, row, takesAvatars),
				versions,
			}) !== row.digest)
	const replace =
		!!row.envelope && !!row.card && !!key && row.card !== cardOf(row.package_id, url ?? "", key.public_key)
	return {
		id: row.id,
		itemId: item.id,
		name: row.name,
		slug: row.slug,
		packageId: row.package_id,
		url: url ?? "",
		customUrl: row.url,
		keyId: row.key_id,
		usedKeyId,
		avatars: JSON.parse(row.avatars),
		state: changed
			? problems.length
				? "draft"
				: "ready"
			: replace
				? "card"
				: drafts.length || !row.envelope
					? "draft"
					: "exported",
		problems: [
			...(versions.length ? [] : ["ファイルが未追加"]),
			...drafts.flatMap((v) => v.problems.map((p) => (drafts.length > 1 ? `${v.version || "下書き"}: ${p}` : p))),
			...problems,
		],
		exportedAt: row.exported_at,
		cardSaved: !!row.card && !replace,
		moved: placesOf(row)
			.map((p) => p.url)
			.filter((u) => u !== url),
		versions,
	}
}

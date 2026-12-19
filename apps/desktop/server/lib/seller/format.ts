import { compareVersions, type Fingerprint, type ItemDetails } from "@avatance/shared"
import type { SellerVersion } from "../../../shared/types"
import type { Row } from "../db"
import { digestOf } from "../hash"
import { UNITY_VERSION } from "../inspect"
import { windowsSafeName } from "../paths"
import { THUMBNAIL_FILE } from "../webp"

export interface Place {
	url: string
	path: string
}

export const fullName = (item: string, variant: string) => `${item} ${variant}`.slice(0, 300)
export const cardOf = (packageId: string, url: string, publicKey: string) => `${packageId} ${url} ${publicKey}`
export const fileName = (name: string) => windowsSafeName(name.slice(0, 100), "avatance")
export const imagePath = (path: string) => path.replace(/index\.json$/, THUMBNAIL_FILE)
export const placesOf = (row: Row): Place[] => JSON.parse(row.places)
export const detailsOf = (item: Row, row: Row, takesAvatars: (category: string) => boolean): ItemDetails => ({
	...(item.booth_item_id ? { itemId: item.booth_item_id } : {}),
	category: item.category,
	tags: JSON.parse(item.tags),
	avatars: takesAvatars(item.category) ? JSON.parse(row.avatars) : [],
	adult: !!item.adult,
	...(item.thumbnail ? { thumbnail: item.thumbnail } : {}),
	...(item.license ? { license: JSON.parse(item.license) } : {}),
})

const placementOf = ({ unlinked, placement }: SellerVersion) => {
	const value = unlinked === null ? placement : "assets-only"
	return value ? { placement: value } : {}
}

export const publicVersions = (versions: SellerVersion[], prints = new Map<string, Fingerprint>()) =>
	versions
		.filter((v) => v.state === "published")
		.sort((a, b) => compareVersions(b.version, a.version))
		.map((v) => ({
			version: v.version,
			description: v.description,
			unity: UNITY_VERSION,
			dependencies: v.deps,
			...placementOf(v),
			...(prints.has(v.id) ? { fingerprint: prints.get(v.id)! } : {}),
			files: v.files.map((f) => ({ url: f.url, filename: f.name, sha256: f.sha256 })),
		}))

interface Content {
	packageId: string
	url: string
	publicKey: string
	name: string
	author: string
	details: ItemDetails
	versions: SellerVersion[]
}

export const contentDigest = ({ packageId, url, publicKey, name, author, details, versions }: Content): string =>
	digestOf([packageId, url, publicKey, name, author, details, publicVersions(versions), "fingerprint"])

import { z } from "zod"
import { BoothId, LIMITS } from "./booth"
import { Sha256 } from "./signed"

export const PROTOCOL = 1
export const MIN_PROTOCOL = 1
export const APP_PORT = 47610
export const APP_ORIGIN = `http://127.0.0.1:${APP_PORT}`

export const EXTENSION_KEY =
	"MIIBIjANBgkqhkiG9w0BAQEFAAOCAQ8AMIIBCgKCAQEAv72/6GMV6livVOsF2cPmNazxf/M/xpxn6aXFhejrgALQhVEGe3t4oOS9JoOW5nixKiMNwIuISkj1yTFSCd/mQSW22+4cJyd5DZ4Lu+uNVy7r8bVVPzweXJML/F5jP7qeHmbZJpTgp30Tp/GiuiXQ7ngXuGFiB1KoXJyZ8iBg9RiXcvvNqKflQS7tv+mmdqpCTpje3df5zgb4C9pWn4TrsZMvZZYu0U+UmGNsZweIyRZc5ADwpl6Ny8bQY+aelOdu/eD3B5zyHADzgWyQ6Y+huljd4FU+cVCQHO1nEP56i4MH8FCxg8cYYQF3Fp7G1iNqKCj6PgsJISGA1EaCPSo+OwIDAQAB"

export const EXTENSION_IDS: readonly string[] = ["jpjpniionkjdeadbdiopgjabmdmodncf"]

const text = (max: number) => z.string().trim().min(1).max(max)
const shop = z.string().trim().max(LIMITS.shop)

export const BoothProduct = z.object({
	itemId: BoothId,
	name: text(LIMITS.name),
	shop: shop.default(""),
})
export type BoothProduct = z.infer<typeof BoothProduct>

export const PairRequest = z.object({ code: z.string().regex(/^\d{6}$/) })
export interface PairResponse {
	token: string
}

const Thumbnail = z
	.string()
	.max(4_000_000)
	.regex(/^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/)

export const BoothDetails = z.object({
	category: z.string().trim().max(LIMITS.category).default(""),
	tags: z.array(text(LIMITS.tag)).max(LIMITS.tags).default([]),
	options: z.array(text(LIMITS.option)).max(LIMITS.options).default([]),
	adult: z.boolean().optional(),
})
export type BoothDetails = z.infer<typeof BoothDetails>

export const DetailsRequest = z.object({
	itemId: BoothId,
	shop: shop.optional(),
	thumbnail: Thumbnail.optional(),
	details: BoothDetails.optional(),
})
export type DetailsRequest = z.infer<typeof DetailsRequest>

export const DownloadRequest = z.object({
	fileId: BoothId,
	path: z.string().min(1).max(4096),
	product: BoothProduct.optional(),
})
export type DownloadRequest = z.infer<typeof DownloadRequest>

export type DownloadState = "inbox" | "update" | "saved"

export interface DownloadResponse {
	ok: true
	ignored?: boolean
	wanted?: Wanted[]
	state?: DownloadState
	file?: { hash: string; name: string }
}

export const RevealRequest = z.union([
	z.object({
		hashes: z.array(Sha256).min(1).max(LIMITS.files),
		release: z.boolean().default(false),
	}),
	z.object({ itemId: BoothId }),
])
export type RevealRequest = z.infer<typeof RevealRequest>

export const LibraryRequest = z.object({
	products: z
		.array(
			BoothProduct.extend({
				files: z.array(z.object({ fileId: BoothId, name: text(LIMITS.name) })).max(LIMITS.files),
			}),
		)
		.max(LIMITS.products),
})
export type LibraryRequest = z.infer<typeof LibraryRequest>

export interface Wanted {
	itemId: string
	thumbnail: boolean
	details: boolean
}

export type ItemState = { state: "saved"; label: string } | { state: "unsorted" }

export const ItemsRequest = z.object({ itemIds: z.array(BoothId).max(LIMITS.products) })
export type ItemsRequest = z.infer<typeof ItemsRequest>

export interface ItemsResponse {
	items: Record<string, ItemState>
}

export type FileState = "owned" | "missing" | "new"

export interface DetailsResponse {
	wanted: Wanted[]
	item: ItemState | null
}

export interface LibraryResponse {
	files: Record<string, FileState>
	wanted?: Wanted[]
}

import { z } from "zod"
import { BoothId, downloadUrl, parseDownloadUrl } from "./booth"
import { isSemver } from "./version"

export const PACKAGE_NAME = /^[a-z0-9][a-z0-9_-]*(\.[a-z0-9_-]+)+$/
export const Deps = z.record(z.string().max(214).regex(PACKAGE_NAME), z.string().min(1).max(100))
export const plainText = (text: string): string =>
	text.replace(/[\x00-\x09\x0b-\x1f\x7f\u202a-\u202e\u2066-\u2069]/g, "")
export const isAvatanceName = (name: string): boolean => /\.avatance$/i.test(name)
export const CARD_LIMIT = 64 * 1024
export const THUMBNAIL_SIZE = 500

const line = (max: number) =>
	z
		.string()
		.max(max)
		.transform((text) => plainText(text).replaceAll("\n", " ").trim())
const title = (max: number) => line(max).pipe(z.string().min(1))

export const HttpsUrl = z
	.string()
	.max(2000)
	.refine((value) => {
		const url = URL.parse(value)
		return url?.protocol === "https:" && !url.username && !url.password && !url.hash && url.href === value
	})
export const Sha256 = z.string().regex(/^[0-9a-f]{64}$/)
export const PackageId = z.string().max(214).regex(PACKAGE_NAME)
const base64 = (max: number) =>
	z
		.string()
		.max(max)
		.regex(/^[A-Za-z0-9+/]+={0,2}$/)

export const AvatanceFile = z.object({
	type: z.literal("avatance"),
	schemaVersion: z.literal(1),
	packageId: PackageId,
	name: title(300),
	author: line(200),
	indexUrl: HttpsUrl,
	publicKey: z
		.string()
		.max(8000)
		.regex(/^ml-dsa-65:[A-Za-z0-9+/]+={0,2}$/),
})
export type AvatanceFile = z.infer<typeof AvatanceFile>

export const Envelope = z.object({
	alg: z.string().max(50),
	payload: z.string().min(2).max(5_000_000),
	signature: base64(20_000),
})
export type Envelope = z.infer<typeof Envelope>

export const PLACEMENTS = ["packages", "assets", "assets-only"] as const
export const Placement = z.enum(PLACEMENTS)
export type Placement = z.infer<typeof Placement>

export const Fingerprint = z.object({
	count: z.number().int().min(0).max(1_000_000),
	hashes: z.number().int().min(1).max(16),
	data: base64(4_000_000),
})
export type Fingerprint = z.infer<typeof Fingerprint>

export const IndexVersion = z.object({
	version: z.string().max(100).refine(isSemver),
	description: z.string().max(5000).transform(plainText),
	unity: z.string().max(20),
	dependencies: Deps,
	placement: Placement.optional(),
	fingerprint: Fingerprint.optional(),
	files: z
		.array(
			z.object({
				url: z.string().refine((url) => {
					const id = parseDownloadUrl(url)
					return id !== null && url === downloadUrl(id)
				}),
				filename: title(300),
				sha256: Sha256,
			}),
		)
		.min(1)
		.max(50),
})
export type IndexVersion = z.infer<typeof IndexVersion>

export const ItemDetails = z.object({
	itemId: BoothId.optional(),
	category: line(100).default(""),
	tags: z.array(title(100)).max(50).default([]),
	avatars: z.array(title(100)).max(200).default([]),
	adult: z.boolean().default(false),
	thumbnail: Sha256.optional(),
})
export type ItemDetails = z.infer<typeof ItemDetails>

export const IndexPayload = z.object({
	type: z.literal("avatance-index"),
	schemaVersion: z.literal(1),
	packageId: PackageId,
	indexUrl: HttpsUrl,
	sequence: z.number().int().min(1).max(Number.MAX_SAFE_INTEGER),
	issuedAt: z.iso.datetime(),
	movedTo: HttpsUrl.optional(),
	name: title(300),
	author: line(200),
	product: title(200).optional(),
	variation: title(200).optional(),
	details: ItemDetails.optional(),
	versions: z
		.array(IndexVersion)
		.max(2000)
		.refine((list) => new Set(list.map((v) => v.version)).size === list.length),
})
export type IndexPayload = z.infer<typeof IndexPayload>

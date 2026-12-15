import { Deps, Sha256 } from "@avatance/shared"
import { z } from "zod"
import { MAIN_PACKAGE } from "../../../shared/types"
import { Id } from "../ids"

const ProductUrl = z
	.string()
	.trim()
	.max(2000)
	.refine(
		(value) => !value || (URL.canParse(value) && new URL(value).protocol === "https:"),
		"https の URL を入力してください",
	)

export const LabelName = z.string().trim().min(1, "名前を入力してください。").max(100)
export const TagName = LabelName
export const AvatarName = LabelName

export const ProductPatch = z
	.object({
		name: z.string().trim().min(1).max(300),
		shop: z.string().trim().max(200),
		url: ProductUrl,
		folderId: Id.nullable(),
		note: z.string().max(20_000),
		adult: z.boolean(),
		published: z.boolean(),
		categoryId: Id.nullable(),
		avatars: z.array(AvatarName).max(200),
		tags: z.array(TagName).max(100),
	})
	.partial()
export type ProductPatch = z.infer<typeof ProductPatch>

export const DraftInput = z.object({
	releaseId: Id.optional(),
	productId: Id.optional(),
	product: z
		.object({
			name: z.string().trim().min(1).max(300),
			shop: z.string().trim().max(200).default(""),
			url: ProductUrl.default(""),
		})
		.optional(),
	packageId: Id.optional(),
	packageName: z.string().trim().min(1).max(200).default(MAIN_PACKAGE),
	avatars: z.array(AvatarName).max(200).default([]),
	label: z.string().trim().max(100).default(""),
	version: z.string().trim().max(100).default(""),
	deps: Deps.default({}),
	files: z
		.array(
			z.object({
				hash: Sha256,
				kind: z.enum(["unity", "archive"]),
				entries: z.array(z.string()).nullable().default(null),
			}),
		)
		.max(200),
})
export type DraftInput = z.input<typeof DraftInput>

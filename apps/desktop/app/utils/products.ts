import type { BoothSuggestion, Product } from "~~/shared/types"

export const thumbUrl = (name: string | null | undefined) => (name ? `/api/thumbnails/${name}` : null)

export const isBlurred = (product?: { adult: boolean } | null) =>
	!!product?.adult && !!useSync().state.value?.settings.blurAdult

export type ProductEdits = Partial<
	Pick<Product, "shop" | "url" | "folderId" | "categoryId" | "tags" | "adult" | "note">
>

export const newProduct = (name: string, booth: BoothSuggestion | null, edits: ProductEdits = {}) => ({
	name,
	shop: booth?.shop ?? "",
	url: booth?.url ?? "",
	...edits,
	boothItemId: booth?.itemId ?? null,
})

export const tagHints = (source: string[], tags: string[]) =>
	source.filter((t) => !tags.includes(t) && !/^(vrchat|vrc|3d)/i.test(t)).slice(0, 12)

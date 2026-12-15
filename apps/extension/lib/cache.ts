import type { BoothDetails, BoothProduct } from "@avatance/shared"
import { fetchItem } from "./item"
import { load, save } from "./storage"

type Entry = BoothProduct & { files: { fileId: string }[] }

const ITEM_LIMIT = 1000
const FILE_LIMIT = 5000

const newest = <T>(record: Record<string, T>, limit: number) => Object.fromEntries(Object.entries(record).slice(-limit))

let writing: Promise<unknown> = Promise.resolve()

export function remember(products: Entry[], images: Record<string, string>, details?: BoothDetails): Promise<void> {
	const result = writing.then(() => store(products, images, details))
	writing = result.catch(() => {})
	return result
}

export const rememberItem = (
	product: BoothProduct,
	fileIds: string[],
	image?: string | null,
	details?: BoothDetails,
): Promise<void> =>
	remember(
		[{ ...product, files: fileIds.map((fileId) => ({ fileId })) }],
		image ? { [product.itemId]: image } : {},
		details,
	)

export async function learn(itemId: string, fileIds: string[]): Promise<BoothProduct | undefined> {
	const item = await fetchItem(itemId)
	if (!item) return
	await rememberItem(item.product, fileIds, item.image, item.details)
	return item.product
}

async function store(products: Entry[], images: Record<string, string>, details?: BoothDetails) {
	const [items, known] = await Promise.all([load("items"), load("files")])
	const fresh = details?.tags.length || details?.category ? details : undefined
	for (const { itemId, shop, name, files } of products) {
		const image = images[itemId] ?? items[itemId]?.image
		const info = fresh ?? items[itemId]?.details
		delete items[itemId]
		items[itemId] = { shop, ...(image ? { image } : {}), ...(info ? { details: info } : {}) }
		for (const { fileId } of files) {
			delete known[fileId]
			known[fileId] = { itemId, name, shop }
		}
	}
	await save({ items: newest(items, ITEM_LIMIT), files: newest(known, FILE_LIMIT) })
}

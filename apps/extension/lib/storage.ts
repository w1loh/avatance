import type { BoothDetails, BoothProduct, DownloadRequest } from "@avatance/shared"

export interface Seen {
	shop: string
	image?: string
	details?: BoothDetails
}

export interface Stored {
	token: string | undefined
	pending: DownloadRequest[]
	items: Record<string, Seen>
	files: Record<string, BoothProduct>
	lastError: string
}

const DEFAULTS: { [K in keyof Stored]: () => Stored[K] } = {
	token: () => undefined,
	pending: () => [],
	items: () => ({}),
	files: () => ({}),
	lastError: () => "",
}

export async function load<K extends keyof Stored>(key: K): Promise<Stored[K]> {
	return ((await browser.storage.local.get(key))[key] as Stored[K] | undefined) ?? DEFAULTS[key]()
}

export const save = (values: Partial<Stored>): Promise<void> => browser.storage.local.set(values)

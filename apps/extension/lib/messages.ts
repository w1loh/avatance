import type { BoothDetails, BoothProduct, ItemState, LibraryRequest, LibraryResponse } from "@avatance/shared"
import type { CardView } from "./cards"

export interface Status {
	paired: boolean
	connected: boolean
	pending: number
	message: string
}
export type Message =
	| { type: "library"; data: LibraryRequest; images: Record<string, string> }
	| { type: "item"; data: BoothProduct; image: string | null; details: BoothDetails; files: string[] }
	| { type: "pair"; code: string }
	| { type: "status" }
	| { type: "group"; product: BoothProduct; image: string | null; fileIds: string[] }
	| { type: "trim"; key: string; fileIds: string[] }
	| { type: "reveal"; key: string }
	| { type: "launch" }
	| { type: "open"; itemId: string }
	| { type: "items"; itemIds: string[] }

export type Push = { type: "card"; view: CardView } | { type: "started"; fileId: string }

export interface Replies {
	library: LibraryResponse
	item: ItemState | null
	pair: Status
	status: Status
	group: null
	trim: null
	reveal: boolean
	launch: boolean
	open: boolean
	items: Record<string, ItemState>
}
export type Reply<T> = { ok: true; data: T } | { ok: false; message: string }

export async function ask<M extends Message>(message: M): Promise<Replies[M["type"]]> {
	const reply: Reply<Replies[M["type"]]> = await browser.runtime.sendMessage(message)
	if (!reply.ok) throw new Error(reply.message)
	return reply.data
}

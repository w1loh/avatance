import type { IndexPayload } from "@avatance/shared"
import { UserError } from "../errors"
import { open } from "../signing"

export interface Source {
	packageId: string
	url: string
	publicKey: string
}

export type Load = (url: string) => Promise<string>

export async function readIndex(load: Load, { packageId, url, publicKey }: Source): Promise<IndexPayload> {
	const payload = open(await load(url), publicKey)
	if (payload.packageId !== packageId)
		throw new UserError(`別のパッケージ（${payload.packageId}）の配布インデックスです。`)
	if (payload.indexUrl !== url)
		throw new UserError(`公開先の URL（${url}）が署名された URL（${payload.indexUrl}）と一致しません。`)
	return payload
}

export async function followIndex(
	load: Load,
	source: Source,
	sequence: number,
): Promise<{ url: string; payload: IndexPayload }> {
	const payload = await readIndex(load, source)
	if (payload.sequence < sequence)
		throw new UserError("確認済みの内容より古い配布インデックスです。内容は適用していません。")
	if (!payload.movedTo || payload.movedTo === source.url) return { url: source.url, payload }
	const moved = await readIndex(load, { ...source, url: payload.movedTo }).catch(() => null)
	return moved && moved.sequence >= payload.sequence
		? { url: payload.movedTo, payload: moved }
		: { url: source.url, payload }
}

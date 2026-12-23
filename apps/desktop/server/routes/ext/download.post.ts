import { readFile, rm, stat } from "node:fs/promises"
import { basename } from "node:path"
import { CARD_LIMIT, DownloadRequest, type DownloadResponse, type DownloadState } from "@avatance/shared"
import { readCard } from "../../lib/card"
import { UserError } from "../../lib/errors"
import { sha256 } from "../../lib/hash"
import { isDrivePath } from "../../lib/paths"

const removable = async (app: ReturnType<typeof useApp>, path: string) =>
	readSettings(app).moveDownloads && (await inDownloads(path))

function stateOf({ lib }: ReturnType<typeof useApp>, hash: string, itemId: string | null): DownloadState {
	if (!lib.files.isUnsorted(hash)) return "saved"
	return itemId && lib.booth.productOf(itemId) ? "update" : "inbox"
}

export default handle(async (event): Promise<DownloadResponse> => {
	checkProtocol(event)
	const { path, fileId, product } = DownloadRequest.parse(await readJson(event, 64 * 1024))
	if (!isDrivePath(path)) throw new UserError("保存先の読み取りに失敗しました。")
	const app = useApp()
	const { lib, delivery, subscriptions } = app
	const info = await stat(path).catch(() => null)
	if (!info?.isFile()) {
		if (lib.booth.hasFile(fileId)) return { ok: true }
		throw new UserError("ダウンロードしたファイルが見つかりません。", 404)
	}
	const data = info.size <= CARD_LIMIT ? await readFile(path) : null
	const card = data && (await readCard(path, data))
	if (card) {
		if (lib.booth.isIgnored(product?.itemId ?? null)) return { ok: true, ignored: true }
		const { registered } = subscriptions.receive(card, product)
		lib.booth.seen(fileId, basename(path), sha256(data!), registered ? undefined : product)
		if (await removable(app, path)) await rm(path).catch(logError)
		return { ok: true, wanted: product ? lib.booth.wanted([product.itemId]) : [] }
	}
	const file = await lib.booth.import(path, fileId, product, delivery.isExpecting(fileId))
	if (!file) return { ok: true, ignored: true }
	delivery.downloaded(fileId, file.hash)
	const after = await stat(path).catch(() => null)
	if (after?.size === info.size && after.mtimeMs === info.mtimeMs && (await removable(app, path)))
		await rm(path).catch(logError)
	const itemId = product?.itemId ?? file.boothItemId
	return {
		ok: true,
		wanted: itemId ? lib.booth.wanted([itemId]) : [],
		state: stateOf(app, file.hash, itemId),
		file: { hash: file.hash, name: file.name },
	}
})

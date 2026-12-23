import { RevealRequest } from "@avatance/shared"
import { UserError } from "../../lib/errors"

export default handle(async (event) => {
	checkProtocol(event)
	const input = RevealRequest.parse(await readJson(event, 64 * 1024))
	const { files, booth } = useApp().lib
	if ("itemId" in input) {
		const target = booth.target(input.itemId)
		if (!target) throw new UserError("Avatance にない商品です。", 404)
		requestReveal(target)
		return { ok: true }
	}
	const shown = [...new Set(input.hashes)].filter((hash) => files.isUnsorted(hash))
	if (!shown.length) throw new UserError("未整理のファイルが見つかりません。", 404)
	requestReveal({ hashes: shown, release: input.release })
	return { ok: true, hashes: shown }
})

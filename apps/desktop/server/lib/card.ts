import { CARD_LIMIT, isAvatanceName } from "@avatance/shared"
import { ZipReader } from "./archive"

export async function readCard(name: string, data: Buffer): Promise<string | null> {
	if (data.length > CARD_LIMIT) return null
	if (isAvatanceName(name)) return data.toString("utf8")
	if (!/\.zip$/i.test(name)) return null
	return ZipReader.use(data, async (zip) => {
		const [entry, ...rest] = zip.contents
		return entry && !rest.length && isAvatanceName(entry.path)
			? (await zip.read(entry, CARD_LIMIT)).toString("utf8")
			: null
	}).catch(() => null)
}

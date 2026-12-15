import type { Fingerprint } from "@avatance/shared"
import type { SellerVersion } from "../../../shared/types"
import { buildFingerprint } from "../fingerprint"
import { digestOf } from "../hash"
import type { Library } from "../library"
import { ProgressLog } from "../progress"

export async function fingerprints(
	lib: Library,
	packageId: string,
	versions: SellerVersion[],
): Promise<Map<string, Fingerprint>> {
	const prints = new Map<string, Fingerprint>()
	for (const { id, state, files } of versions) {
		if (state !== "published") continue
		const hashes = files.map((f) => f.sha256)
		const key = digestOf([packageId, hashes])
		const saved = lib.one("SELECT fingerprint FROM seller_versions WHERE id = ?", id)?.fingerprint
		const known = saved ? JSON.parse(saved) : null
		if (known?.key === key) {
			prints.set(id, known.print)
			continue
		}
		if (!hashes.every((hash) => lib.store.has(hash))) continue
		await lib.assetIndex.index(new ProgressLog(), hashes)
		const assets = lib.all(
			"SELECT guid, sha256 FROM asset_index WHERE hash IN (SELECT value FROM json_each(?))",
			JSON.stringify(hashes),
		) as { guid: string; sha256: string }[]
		if (!assets.length) continue
		const print = buildFingerprint(packageId, assets)
		lib.run("UPDATE seller_versions SET fingerprint = ? WHERE id = ?", JSON.stringify({ key, print }), id)
		prints.set(id, print)
	}
	return prints
}

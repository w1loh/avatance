import { createHash } from "node:crypto"
import type { Fingerprint } from "@avatance/shared"

const BITS = 12
const HASHES = 8

type Key = readonly [tag: "g" | "c", value: string]

export const byGuid = (guid: string, sha256: string): Key => ["g", `${guid} ${sha256}`]
export const byContent = (sha256: string): Key => ["c", sha256]

const positions = (packageId: string, [tag, value]: Key, size: number, hashes: number) => {
	const digest = createHash("sha256").update(`${tag}\n${packageId}\n${value}`).digest()
	const a = digest.readUInt32LE(0)
	const b = (digest.readUInt32LE(4) | 1) >>> 0
	return Array.from({ length: hashes }, (_, i) => (a + i * b) % size)
}

export function buildFingerprint(packageId: string, assets: { guid: string; sha256: string }[]): Fingerprint {
	const keys = new Map<string, Key>()
	for (const { guid, sha256 } of assets)
		for (const key of [byGuid(guid, sha256), byContent(sha256)]) keys.set(key.join(" "), key)
	const bits = Buffer.alloc(Math.max(8, Math.ceil((keys.size * BITS) / 8)))
	for (const key of keys.values())
		for (const at of positions(packageId, key, bits.length * 8, HASHES)) bits[at >> 3]! |= 1 << (at & 7)
	return { count: new Set(assets.map((a) => a.guid)).size, hashes: HASHES, data: bits.toString("base64") }
}

export class Filter {
	private readonly bits: Buffer

	constructor(
		private readonly packageId: string,
		readonly print: Fingerprint,
	) {
		this.bits = Buffer.from(print.data, "base64")
	}

	get count(): number {
		return this.print.count
	}

	has(key: Key): boolean {
		return positions(this.packageId, key, this.bits.length * 8, this.print.hashes).every(
			(at) => (this.bits[at >> 3]! >> (at & 7)) & 1,
		)
	}
}

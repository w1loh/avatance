import { hash } from "node:crypto"
import type { Fingerprint } from "@avatance/shared"

const BITS = 12
const HASHES = 8

type Key = readonly [tag: "g" | "c", value: string]

export const byGuid = (guid: string, sha256: string): Key => ["g", `${guid} ${sha256}`]
export const byContent = (sha256: string): Key => ["c", sha256]

const seeds = (packageId: string, [tag, value]: Key) => {
	const digest = hash("sha256", `${tag}\n${packageId}\n${value}`, "buffer")
	return [digest.readUInt32LE(0), (digest.readUInt32LE(4) | 1) >>> 0] as const
}

export function buildFingerprint(packageId: string, assets: { guid: string; sha256: string }[]): Fingerprint {
	const keys = new Map<string, Key>()
	for (const { guid, sha256 } of assets)
		for (const key of [byGuid(guid, sha256), byContent(sha256)]) keys.set(key.join(" "), key)
	const bits = Buffer.alloc(Math.max(8, Math.ceil((keys.size * BITS) / 8)))
	const size = bits.length * 8
	for (const key of keys.values()) {
		const [a, b] = seeds(packageId, key)
		for (let i = 0; i < HASHES; i++) {
			const at = (a + i * b) % size
			bits[at >> 3]! |= 1 << (at & 7)
		}
	}
	return { count: new Set(assets.map((a) => a.guid)).size, hashes: HASHES, data: bits.toString("base64") }
}

export class Filter {
	private readonly bits: Buffer
	private readonly size: number

	constructor(
		private readonly packageId: string,
		readonly print: Fingerprint,
	) {
		this.bits = Buffer.from(print.data, "base64")
		this.size = this.bits.length * 8
	}

	get count(): number {
		return this.print.count
	}

	has(key: Key): boolean {
		const [a, b] = seeds(this.packageId, key)
		for (let i = 0; i < this.print.hashes; i++) {
			const at = (a + i * b) % this.size
			if (!((this.bits[at >> 3]! >> (at & 7)) & 1)) return false
		}
		return true
	}
}

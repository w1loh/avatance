const MASK = (1n << 64n) - 1n
const P1 = 0x9e3779b185ebca87n
const P2 = 0xc2b2ae3d27d4eb4fn
const P3 = 0x165667b19e3779f9n
const P4 = 0x85ebca77c2b2ae63n
const P5 = 0x27d4eb2f165667c5n

const wrap = (value: bigint) => value & MASK
const rotate = (value: bigint, bits: bigint) => wrap(value << bits) | (value >> (64n - bits))
const round = (state: bigint, lane: bigint) => wrap(rotate(wrap(state + lane * P2), 31n) * P1)

export function xxhash64(text: string): bigint {
	const data = new TextEncoder().encode(text)
	const view = new DataView(data.buffer, data.byteOffset, data.byteLength)
	let at = 0
	let hash = P5
	if (data.length >= 32) {
		const lanes = [wrap(P1 + P2), P2, 0n, wrap(-P1)]
		for (; at + 32 <= data.length; at += 32)
			for (let i = 0; i < 4; i++) lanes[i] = round(lanes[i]!, view.getBigUint64(at + i * 8, true))
		hash = wrap(rotate(lanes[0]!, 1n) + rotate(lanes[1]!, 7n) + rotate(lanes[2]!, 12n) + rotate(lanes[3]!, 18n))
		for (const lane of lanes) hash = wrap((hash ^ round(0n, lane)) * P1 + P4)
	}
	hash = wrap(hash + BigInt(data.length))
	for (; at + 8 <= data.length; at += 8)
		hash = wrap(rotate(hash ^ round(0n, view.getBigUint64(at, true)), 27n) * P1 + P4)
	if (at + 4 <= data.length) {
		hash = wrap(rotate(hash ^ wrap(BigInt(view.getUint32(at, true)) * P1), 23n) * P2 + P3)
		at += 4
	}
	for (; at < data.length; at++) hash = wrap(rotate(hash ^ wrap(BigInt(data[at]!) * P5), 11n) * P1)
	hash = wrap((hash ^ (hash >> 33n)) * P2)
	hash = wrap((hash ^ (hash >> 29n)) * P3)
	return hash ^ (hash >> 32n)
}

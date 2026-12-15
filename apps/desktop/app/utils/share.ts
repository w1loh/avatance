type Plain = Record<string, unknown>

const isPlain = (value: unknown): value is Plain =>
	typeof value === "object" && value !== null && Object.getPrototypeOf(value) === Object.prototype
const keyOf = (value: unknown): unknown =>
	isPlain(value) ? (value.id ?? value.hash ?? value.packageId ?? value.sha256) : undefined

export function share<T>(old: unknown, next: T): T {
	if (Object.is(old, next)) return old as T
	if (Array.isArray(old) && Array.isArray(next)) {
		const keyed = old.length > 0 && old.every((item) => typeof keyOf(item) === "string")
		const known = keyed ? new Map(old.map((item) => [keyOf(item), item])) : null
		const items = next.map((item, i) => share(known ? known.get(keyOf(item)) : old[i], item))
		return (items.length === old.length && items.every((item, i) => item === old[i]) ? old : items) as T
	}
	if (isPlain(old) && isPlain(next)) {
		const keys = Object.keys(next)
		let same = keys.length === Object.keys(old).length
		const result: Plain = {}
		for (const key of keys) {
			result[key] = share(old[key], next[key])
			if (result[key] !== old[key]) same = false
		}
		return (same ? old : result) as T
	}
	return next
}

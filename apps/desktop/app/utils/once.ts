export function shared<K, T>(kept: Map<K, Promise<T>>, key: K, open: () => Promise<T>): Promise<T> {
	const known = kept.get(key)
	if (known) return known
	const opened = open()
	kept.set(key, opened)
	opened.catch(() => kept.delete(key))
	return opened
}

export function once<T>(open: () => Promise<T>): () => Promise<T> {
	const kept = new Map<string, Promise<T>>()
	return () => shared(kept, "", open)
}

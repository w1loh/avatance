interface Evidence {
	present: Set<string>
	unmatched: number
}

const isTwin = (a: Evidence, b: Evidence) =>
	a.unmatched === b.unmatched &&
	a.present.size === b.present.size &&
	[...a.present].every((key) => b.present.has(key))

export function distinct<T extends Evidence>(list: T[]): T[] {
	if (list.length < 2) return list
	const kept = new Set(list)
	const holders = new Map<string, number>()
	for (const { present } of list) for (const key of present) holders.set(key, (holders.get(key) ?? 0) + 1)
	const weakest = [...list].sort((a, b) => b.unmatched - a.unmatched || a.present.size - b.present.size)
	for (const item of weakest) {
		const twins = [...kept].filter((other) => isTwin(item, other)).length
		if ([...item.present].some((key) => holders.get(key)! <= twins)) continue
		kept.delete(item)
		for (const key of item.present) holders.set(key, holders.get(key)! - 1)
	}
	return list.filter((item) => kept.has(item))
}

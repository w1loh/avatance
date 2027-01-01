export function seek(count: number, timeOf: (index: number) => number, time: number): number {
	let [low, high] = [0, count - 1]
	while (low < high) {
		const middle = Math.ceil((low + high) / 2)
		if (timeOf(middle) <= time) low = middle
		else high = middle - 1
	}
	return Math.max(low, 0)
}

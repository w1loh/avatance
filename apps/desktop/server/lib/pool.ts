export const PARALLEL = 4

export async function each<T>(list: T[], limit: number, run: (item: T) => Promise<void>): Promise<void> {
	let at = 0
	await Promise.all(
		Array.from({ length: Math.min(limit, list.length) }, async () => {
			while (at < list.length) await run(list[at++]!)
		}),
	)
}

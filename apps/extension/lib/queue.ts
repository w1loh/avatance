import type { DownloadRequest } from "@avatance/shared"
import { AppError } from "./app"

export interface Store {
	get: () => Promise<DownloadRequest[]>
	set: (items: DownloadRequest[]) => Promise<void>
}

const FINAL = [400, 404, 413, 415, 422]

export const isFinal = (error: unknown): boolean => error instanceof AppError && FINAL.includes(error.status)

export class Queue {
	private last: Promise<unknown> = Promise.resolve()

	constructor(
		private readonly store: Store,
		private readonly send: (item: DownloadRequest) => Promise<unknown>,
	) {}

	private exclusive<T>(run: () => Promise<T>): Promise<T> {
		const result = this.last.then(run)
		this.last = result.catch(() => {})
		return result
	}

	add(item: DownloadRequest): Promise<void> {
		return this.exclusive(async () => {
			const items = await this.store.get()
			await this.store.set([...items.filter((i) => i.path !== item.path), item].slice(-500))
		})
	}

	flush(): Promise<{ left: number; errors: string[] }> {
		return this.exclusive(async () => {
			const errors: string[] = []
			let items = await this.store.get()
			for (const item of items) {
				try {
					await this.send(item)
				} catch (error) {
					errors.push((error as Error).message)
					if (!isFinal(error)) break
				}
				items = items.filter((i) => i !== item)
				await this.store.set(items)
			}
			return { left: items.length, errors }
		})
	}
}

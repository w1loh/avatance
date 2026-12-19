import { hasUpdate, type ProjectItem } from "../../../shared/types"
import type { Library } from "../library"
import type { ItemBuilder } from "./items"
import type { Scan } from "./judge"

export interface ProjectOverview {
	items: ProjectItem[]
	updates: ProjectItem[]
	avatars: string[]
}

export class Overview {
	private readonly cache = new Map<string, { key: string; value: ProjectOverview }>()

	constructor(
		private readonly lib: Library,
		private readonly builder: ItemBuilder,
	) {}

	of(id: string): ProjectOverview | null {
		const row = this.lib.one("SELECT scan, scanned_at FROM projects WHERE id = ? AND scan IS NOT NULL", id)
		if (!row) return null
		const { library, indexes } = this.lib.revisions()
		const key = `${row.scanned_at}/${library}/${indexes}`
		const cached = this.cache.get(id)
		if (cached?.key === key) return cached.value
		const items = this.builder.items(JSON.parse(row.scan) as Scan)
		const value = { items, updates: items.filter(hasUpdate), avatars: this.avatars(items) }
		this.cache.set(id, { key, value })
		return value
	}

	private avatars(items: ProjectItem[]): string[] {
		const ids = [...new Set(items.map((i) => i.productId))]
		if (!ids.length) return []
		return this.lib
			.all(
				`SELECT a.name FROM avatars a JOIN avatar_products ap ON ap.avatar_id = a.id
        WHERE ap.product_id IN (${ids.map(() => "?").join()}) ORDER BY a.position, a.name`,
				...ids,
			)
			.map((row) => row.name as string)
	}
}

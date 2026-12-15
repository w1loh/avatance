import { UserError } from "./errors"
import { newId } from "./ids"
import type { Library } from "./library"
import { now } from "./time"

export interface ShopRepository {
	id: string
	shop: string
	enabled: boolean
	registered: boolean
	fetchedAt: string | null
}

const CONFIRMED = 2

export class Repositories {
	constructor(private readonly lib: Library) {}

	list(): ShopRepository[] {
		return this.lib.all("SELECT * FROM shop_repositories ORDER BY shop").map((row) => ({
			id: row.id,
			shop: row.shop,
			enabled: !!row.enabled,
			registered: !!row.enabled && row.requests >= CONFIRMED,
			fetchedAt: row.fetched_at,
		}))
	}

	find(id: string): ShopRepository {
		const found = this.list().find((r) => r.id === id)
		if (!found) throw new UserError("リポジトリが見つかりません。", 404)
		return found
	}

	set(shop: string, enabled: boolean): void {
		if (enabled && !this.lib.one("SELECT 1 FROM products WHERE shop = ?", shop))
			throw new UserError("ショップが見つかりません。", 404)
		this.lib.run(
			`INSERT INTO shop_repositories (id, shop, enabled) VALUES (?, ?, ?)
      ON CONFLICT(shop) DO UPDATE SET enabled = excluded.enabled, requests = 0, fetched_at = NULL WHERE enabled <> excluded.enabled`,
			newId(),
			shop,
			Number(enabled),
		)
	}

	opened(id: string): void {
		if (!this.find(id).enabled) throw new UserError("先にこのショップの分割を有効にしてください。", 409)
		this.lib.run("UPDATE shop_repositories SET requests = 0 WHERE id = ? AND requests < ?", id, CONFIRMED)
	}

	fetched(id?: string): void {
		const at = now()
		if (id)
			this.lib.run(
				"UPDATE shop_repositories SET requests = requests + 1, fetched_at = ? WHERE id = ? AND enabled = 1",
				at,
				id,
			)
		else this.lib.setSetting("alcomFetchedAt", at)
	}

	mainFetchedAt(): string | null {
		return this.lib.setting("alcomFetchedAt")
	}
}

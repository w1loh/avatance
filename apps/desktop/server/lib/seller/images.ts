import { sha256 } from "../hash"
import type { Library } from "../library"

export class Images {
	constructor(private readonly lib: Library) {}

	get(hash: string): Buffer | null {
		const row = this.lib.one("SELECT data FROM seller_images WHERE sha256 = ?", hash)
		return row ? Buffer.from(row.data) : null
	}

	save(data: Buffer | "" | null): string | null {
		if (!data) return null
		const hash = sha256(data)
		this.lib.run("INSERT OR IGNORE INTO seller_images (sha256, data) VALUES (?, ?)", hash, data)
		return hash
	}

	clean(): void {
		this.lib
			.run(`DELETE FROM seller_images WHERE sha256 NOT IN (SELECT thumbnail FROM seller_items WHERE thumbnail IS NOT NULL
      UNION SELECT exported_thumbnail FROM seller_variants WHERE exported_thumbnail IS NOT NULL)`)
	}
}

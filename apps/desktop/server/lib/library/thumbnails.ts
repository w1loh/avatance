import { copyFileSync, existsSync } from "node:fs"
import { rm, writeFile } from "node:fs/promises"
import { extname, join } from "node:path"
import type { Library } from "."
import { afterCommit, onRollback } from "../db"
import { UserError } from "../errors"
import { newId } from "../ids"

const DATA_URL_LIMIT = Math.ceil((5 * 1024 * 1024) / 3) * 4 + 32

const EXTENSION: Record<string, string> = { png: "png", jpeg: "jpg", webp: "webp" }

export class Thumbnails {
	constructor(private readonly lib: Library) {}

	path(name: string): string {
		return join(this.lib.dataDir, "thumbnails", name)
	}

	async remove(name: string | null): Promise<void> {
		if (name) await rm(this.path(name), { force: true })
	}

	discard(name: string | null): Promise<void> {
		if (!name) return Promise.resolve()
		if (!this.lib.db.isTransaction) return this.remove(name)
		afterCommit(this.lib.db, () => this.remove(name))
		return Promise.resolve()
	}

	async save(dataUrl: string | null): Promise<string | null> {
		if (!dataUrl) return null
		const match =
			dataUrl.length <= DATA_URL_LIMIT && dataUrl.match(/^data:image\/(png|jpeg|webp);base64,([A-Za-z0-9+/=]+)$/)
		if (!match) throw new UserError("PNG、JPEG、WebP の画像のみ使用可能です（5 MB 以下）。")
		const name = `${newId()}.${EXTENSION[match[1]!]}`
		await writeFile(this.path(name), Buffer.from(match[2]!, "base64"), { flag: "wx" })
		return name
	}

	async set(id: string, dataUrl: string | null, own = false): Promise<void> {
		const old = this.lib.products.get(id).thumbnail
		const name = await this.save(dataUrl)
		this.lib.run(
			"UPDATE products SET thumbnail = ?, own_thumbnail = ? WHERE id = ?",
			name,
			Number(own && !!name),
			id,
		)
		await this.discard(old)
	}

	isOwn(id: string): boolean {
		return !!this.lib.one("SELECT own_thumbnail FROM products WHERE id = ?", id)?.own_thumbnail
	}

	copy(name: string | null): string | null {
		const image = name && this.path(name)
		if (!image || !existsSync(image)) return null
		const copy = newId() + extname(image)
		copyFileSync(image, this.path(copy))
		onRollback(this.lib.db, () => this.remove(copy))
		return copy
	}
}

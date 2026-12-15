import { plainText } from "@avatance/shared"
import type { Seller } from "."
import { transaction } from "../db"
import { UserError } from "../errors"
import { newId } from "../ids"
import type { Library } from "../library"
import { createKey, type KeyPair, lockKey, publicOf, unlockKey } from "../signing"
import { now } from "../time"
import { fileName } from "./format"

export interface Vault {
	protect: (data: Buffer) => Promise<string>
	unprotect: (data: string) => Promise<Buffer>
}

export class Keys {
	private readonly lib: Library

	constructor(
		private readonly seller: Seller,
		private readonly vault: Vault,
	) {
		this.lib = seller.lib
	}

	shopKey(): string | null {
		return this.lib.setting("sellerKey")
	}

	add(name: string): Promise<string> {
		return this.insert(name, createKey(), !this.shopKey())
	}

	private async insert(
		name: string,
		pair: KeyPair,
		shop: boolean,
		backedUpAt: string | null = null,
	): Promise<string> {
		const secret = await this.vault.protect(pair.secret)
		const id: string =
			this.lib.one("SELECT id FROM seller_keys WHERE public_key = ?", pair.publicKey)?.id ?? newId()
		this.lib.run(
			`INSERT INTO seller_keys (id, name, public_key, secret, backed_up_at, created_at) VALUES (?, ?, ?, ?, ?, ?)
      ON CONFLICT(id) DO UPDATE SET secret = excluded.secret, backed_up_at = COALESCE(excluded.backed_up_at, backed_up_at)`,
			id,
			name,
			pair.publicKey,
			secret,
			backedUpAt,
			now(),
		)
		if (shop) this.lib.setSetting("sellerKey", id)
		return id
	}

	async secret(id: string): Promise<KeyPair> {
		const row = this.seller.find("seller_keys", id)
		const secret = await this.vault.unprotect(row.secret).catch(() => null)
		if (!secret || publicOf(secret) !== row.public_key)
			throw new UserError(`「${row.name}」をこの PC で復号できません。バックアップから読み込んでください。`, 409)
		return { publicKey: row.public_key, secret }
	}

	useForShop(id: string): void {
		this.seller.find("seller_keys", id)
		this.lib.setSetting("sellerKey", id)
	}

	rename(id: string, name: string): void {
		this.seller.find("seller_keys", id)
		this.lib.run("UPDATE seller_keys SET name = ? WHERE id = ?", name, id)
	}

	remove(id: string): void {
		this.seller.find("seller_keys", id)
		if (
			this.shopKey() === id ||
			this.lib.one(
				"SELECT 1 FROM seller_items WHERE key_id = ? UNION SELECT 1 FROM seller_variants WHERE key_id = ?",
				id,
				id,
			)
		)
			throw new UserError("使用中の鍵は削除不可です。", 409)
		this.lib.run("DELETE FROM seller_keys WHERE id = ?", id)
	}

	async backup(id: string, passphrase: string): Promise<{ name: string; text: string }> {
		const { name } = this.seller.find("seller_keys", id)
		const text = await lockKey(name, await this.secret(id), passphrase)
		this.lib.run("UPDATE seller_keys SET backed_up_at = ? WHERE id = ?", now(), id)
		return { name: `${fileName(name)}.avatance-key`, text }
	}

	async import(text: string, passphrase: string): Promise<string> {
		const { name, ...pair } = await unlockKey(text, passphrase)
		return this.insert(plainText(name), pair, !this.shopKey(), now())
	}

	async replace(id: string, name: string): Promise<string> {
		this.seller.find("seller_keys", id)
		const next = await this.insert(name, createKey(), this.shopKey() === id)
		transaction(this.lib.db, () => {
			this.lib.run("UPDATE seller_items SET key_id = ? WHERE key_id = ?", next, id)
			this.lib.run("UPDATE seller_variants SET key_id = ? WHERE key_id = ?", next, id)
		})
		return next
	}
}

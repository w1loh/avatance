import { avatarKey, cleanAlias, findAvatar } from "@avatance/shared"
import type { Library } from "."
import { type Avatar, GENERIC_AVATAR, MAIN_PACKAGE } from "../../../shared/types"
import { onRollback, transaction } from "../db"
import { UserError } from "../errors"
import { newId } from "../ids"
import { MIGRATED } from "./rules"

interface Entry {
	id: string
	name: string
	aliases: string[]
}

export class Avatars {
	private entries: Entry[] | null = null

	constructor(private readonly lib: Library) {}

	private dictionary(): Entry[] {
		this.entries ??= this.lib
			.all("SELECT id, name, aliases FROM avatars ORDER BY position, name")
			.map((a) => ({ id: a.id, name: a.name, aliases: JSON.parse(a.aliases) }))
		return this.entries
	}

	private forget(): void {
		this.entries = null
		onRollback(this.lib.db, () => {
			this.entries = null
		})
	}

	ofProduct(id: string): string[] {
		return this.lib
			.all(
				"SELECT v.name FROM product_avatars JOIN avatars v ON v.id = avatar_id WHERE product_id = ? ORDER BY v.name",
				id,
			)
			.map((a) => a.name)
	}

	setProduct(id: string, avatars: string[]): void {
		this.lib.run("DELETE FROM product_avatars WHERE product_id = ?", id)
		for (const avatar of this.ids(avatars))
			this.lib.run("INSERT INTO product_avatars (product_id, avatar_id) VALUES (?, ?)", id, avatar)
	}

	add(productId: string, avatars: string[]): void {
		if (this.lib.products.get(productId).kind === "indexed")
			return this.setProduct(productId, [...this.ofProduct(productId), ...avatars])
		transaction(this.lib.db, () => {
			const targets = this.lib.packages.list(productId).filter((p) => !p.shared)
			if (!targets.length) this.setPackage(this.lib.packages.create(productId, MAIN_PACKAGE), avatars)
			for (const pkg of targets) this.setPackage(pkg.id, [...pkg.avatars, ...avatars])
		})
	}

	setPackage(packageId: string, avatars: string[]): void {
		this.lib.run("DELETE FROM package_avatars WHERE package_id = ?", packageId)
		for (const id of this.ids(avatars))
			this.lib.run("INSERT INTO package_avatars (package_id, avatar_id) VALUES (?, ?)", packageId, id)
	}

	private ids(avatars: string[]): Set<string> {
		const ids = new Set<string>()
		for (const name of avatars)
			ids.add(findAvatar(name, this.dictionary())?.id ?? this.save(null, { name, aliases: [] }))
		return ids
	}

	list(): Avatar[] {
		return this.lib.memo("avatars", ["library"], () =>
			this.lib
				.all(`SELECT a.*, COALESCE(m.migrated_to, p.product_id) product_id FROM avatars a
      LEFT JOIN avatar_products p ON p.avatar_id = a.id
      LEFT JOIN (SELECT d.id, MIN(k.migrated_to) migrated_to FROM products d JOIN packages k ON k.product_id = d.id
        WHERE k.migrated_to IS NOT NULL AND ${MIGRATED} GROUP BY d.id) m ON m.id = p.product_id
      ORDER BY a.position, a.name`)
				.map((a) => ({ id: a.id, name: a.name, aliases: JSON.parse(a.aliases), productId: a.product_id })),
		)
	}

	save(id: string | null, input: { name: string; aliases: string[] }): string {
		const all = this.dictionary()
		const old = all.find((a) => a.id === id)
		if (id && !old) throw new UserError("アバターが見つかりません。", 404)
		if (old?.name === GENERIC_AVATAR && input.name !== old.name)
			throw new UserError(`「${GENERIC_AVATAR}」の名前は変更不可です。`)
		const same = findAvatar(
			input.name,
			all.filter((a) => a !== old),
		)
		if (same)
			throw new UserError(
				same.name === input.name
					? `「${same.name}」はすでに存在します。`
					: `「${input.name}」は「${same.name}」として登録済みです。`,
				409,
			)
		const known = new Set([avatarKey(input.name)])
		const aliases = [...input.aliases, ...(old && old.name !== input.name ? [old.name] : [])]
			.map(cleanAlias)
			.filter((alias) => alias && !known.has(avatarKey(alias)) && known.add(avatarKey(alias)))
		const next = id ?? newId()
		this.lib.run(
			"INSERT INTO avatars (id, name, aliases, position) VALUES (?, ?, ?, 1) ON CONFLICT(id) DO UPDATE SET name = excluded.name, aliases = excluded.aliases",
			next,
			input.name,
			JSON.stringify(aliases),
		)
		this.forget()
		return next
	}

	delete(id: string): void {
		if (this.dictionary().some((a) => a.id === id && a.name === GENERIC_AVATAR))
			throw new UserError(`「${GENERIC_AVATAR}」は削除不可です。`)
		this.lib.run("DELETE FROM avatars WHERE id = ?", id)
		this.forget()
	}

	link(name: string, productId: string | null): void {
		const avatar = findAvatar(name, this.dictionary())?.id ?? this.save(null, { name, aliases: [] })
		if (productId) {
			this.lib.run(
				"INSERT INTO avatar_products (avatar_id, product_id) VALUES (?, ?) ON CONFLICT(avatar_id) DO UPDATE SET product_id = excluded.product_id",
				avatar,
				this.lib.products.get(productId).id,
			)
		} else {
			this.lib.run("DELETE FROM avatar_products WHERE avatar_id = ?", avatar)
		}
	}
}

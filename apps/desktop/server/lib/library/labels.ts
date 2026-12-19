import type { Library } from "."
import { type AvatarScope, DEFAULT_AVATAR_SCOPE, type Definition } from "../../../shared/types"
import { UserError } from "../errors"
import { newId } from "../ids"
import { CATEGORIES } from "../schema"

export type DefinitionKind = "categories" | "tags"

export class Labels {
	constructor(private readonly lib: Library) {}

	list(kind: DefinitionKind): Definition[] {
		return this.lib.all(
			`SELECT id, name${kind === "tags" ? ", icon" : ", avatar_scope avatarScope"} FROM ${kind} ORDER BY ${kind === "categories" ? "position, rowid" : "name"}`,
		) as Definition[]
	}

	add(kind: DefinitionKind, name: string): string {
		if (this.lib.one(`SELECT 1 FROM ${kind} WHERE name = ?`, name))
			throw new UserError(`「${name}」はすでに存在します。`, 409)
		if (kind === "tags") {
			const id = newId()
			this.lib.run("INSERT INTO tags (id, name) VALUES (?, ?)", id, name)
			return id
		}
		const builtin = CATEGORIES.find(
			(c) => c.name === name && !this.lib.one("SELECT 1 FROM categories WHERE id = ?", c.id),
		)
		const id = builtin?.id ?? newId()
		this.lib.run(
			"INSERT INTO categories (id, name, source, position, avatar_scope) VALUES (?, ?, ?, ?, ?)",
			id,
			name,
			builtin?.source ?? null,
			builtin?.position ?? 100,
			builtin?.avatarScope ?? DEFAULT_AVATAR_SCOPE,
		)
		return id
	}

	avatarRule(by: "id" | "name" = "id"): (key: string | null) => boolean {
		const scopes = new Map(
			this.lib
				.all(`SELECT ${by} key, avatar_scope FROM categories`)
				.map((c) => [c.key as string, c.avatar_scope]),
		)
		return (key) => (scopes.get(key ?? "") ?? DEFAULT_AVATAR_SCOPE) === DEFAULT_AVATAR_SCOPE
	}

	takesAvatars(categoryId: string | null): boolean {
		return this.avatarRule()(categoryId)
	}

	setAvatarScope(id: string, scope: AvatarScope): void {
		if (!this.lib.run("UPDATE categories SET avatar_scope = ? WHERE id = ?", scope, id))
			throw new UserError("対象が見つかりません。", 404)
	}

	rename(kind: DefinitionKind, id: string, name: string, icon?: string): void {
		if (this.lib.one(`SELECT 1 FROM ${kind} WHERE name = ? AND id <> ?`, name, id))
			throw new UserError(`「${name}」はすでに存在します。`, 409)
		if (!this.lib.run(`UPDATE ${kind} SET name = ? WHERE id = ?`, name, id))
			throw new UserError("対象が見つかりません。", 404)
		if (icon && kind === "tags") this.lib.run("UPDATE tags SET icon = ? WHERE id = ?", icon, id)
	}

	delete(kind: DefinitionKind, id: string): void {
		this.lib.run(`DELETE FROM ${kind} WHERE id = ?`, id)
	}

	fromBooth(source: string): string | null {
		return (
			this.lib.one(
				"SELECT id FROM categories WHERE source = ? OR name IN (?, ?) ORDER BY source IS ? DESC LIMIT 1",
				source,
				source,
				source.replace(/^3D/, ""),
				source,
			)?.id ?? null
		)
	}
}

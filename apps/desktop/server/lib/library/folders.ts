import type { Library } from "."
import { FAVORITES, type Folder } from "../../../shared/types"
import { UserError } from "../errors"
import { newId } from "../ids"

export class Folders {
	constructor(private readonly lib: Library) {}

	list(): Folder[] {
		return this.lib
			.all("SELECT * FROM folders ORDER BY id = ? DESC, name", FAVORITES)
			.map((f) => ({ id: f.id, name: f.name, parentId: f.parent_id, icon: f.icon }))
	}

	save(input: { id?: string; name: string; parentId: string | null; icon?: string }): string {
		const folders = this.list()
		const old = folders.find((f) => f.id === input.id)
		if (input.id && !old) throw new UserError("フォルダが見つかりません。", 404)
		if (old?.id === FAVORITES && (input.name !== old.name || input.parentId))
			throw new UserError(`「${old.name}」の名前と場所は変更不可です。`)
		const icon = input.icon ?? old?.icon ?? "folder"
		if (input.parentId && !folders.some((f) => f.id === input.parentId))
			throw new UserError("親フォルダが見つかりません。", 404)
		for (let at = input.parentId; at && input.id; at = folders.find((f) => f.id === at)?.parentId ?? null) {
			if (at === input.id) throw new UserError("自身の内部への移動は不可能です。")
		}
		if (input.id) {
			this.lib.run(
				"UPDATE folders SET name = ?, parent_id = ?, icon = ? WHERE id = ?",
				input.name,
				input.parentId,
				icon,
				input.id,
			)
			return input.id
		}
		const id = newId()
		this.lib.run(
			"INSERT INTO folders (id, name, parent_id, icon) VALUES (?, ?, ?, ?)",
			id,
			input.name,
			input.parentId,
			icon,
		)
		return id
	}

	delete(id: string): void {
		if (id === FAVORITES) throw new UserError("「お気に入り」は削除不可です。")
		this.lib.run("DELETE FROM folders WHERE id = ?", id)
	}
}

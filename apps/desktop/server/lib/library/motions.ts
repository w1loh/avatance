import type { Library } from "."
import type { MotionLayout, OwnMotion, PackedRecording } from "../../../shared/types"
import { transaction } from "../db"
import { UserError } from "../errors"
import { newId } from "../ids"

const LAYOUT = "motions"

export class Motions {
	constructor(private readonly lib: Library) {}

	list(): OwnMotion[] {
		return this.lib
			.all("SELECT id, name, still FROM motions ORDER BY rowid")
			.map((row) => ({ id: row.id, name: row.name, still: !!row.still }))
	}

	recording(id: string): PackedRecording {
		const row = this.lib.one("SELECT recording FROM motions WHERE id = ?", id)
		if (!row) throw new UserError("動きが見つかりません。", 404)
		return JSON.parse(row.recording)
	}

	add(motions: { name: string; still: boolean; recording: PackedRecording }[]): string[] {
		return transaction(this.lib.db, () =>
			motions.map(({ name, still, recording }) => {
				const id = newId()
				this.lib.run(
					"INSERT INTO motions (id, name, still, recording) VALUES (?, ?, ?, ?)",
					id,
					name,
					Number(still),
					JSON.stringify(recording),
				)
				return id
			}),
		)
	}

	rename(id: string, name: string): void {
		if (!this.lib.run("UPDATE motions SET name = ? WHERE id = ?", name, id))
			throw new UserError("動きが見つかりません。", 404)
	}

	delete(id: string): void {
		this.lib.run("DELETE FROM motions WHERE id = ?", id)
	}

	layout(): MotionLayout {
		return JSON.parse(this.lib.setting(LAYOUT) ?? '{"order":[],"hidden":[]}')
	}

	arrange({ order, hide, show }: { order?: string[]; hide?: string; show?: string }): void {
		const now = this.layout()
		const hidden = now.hidden.filter((id) => id !== hide && id !== show)
		if (hide) hidden.push(hide)
		this.lib.setSetting(LAYOUT, JSON.stringify({ order: order ?? now.order, hidden }))
	}
}

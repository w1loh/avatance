import { compareVersions } from "@avatance/shared"
import type { Library } from "."
import type { Package } from "../../../shared/types"
import { transaction } from "../db"
import { UserError } from "../errors"
import { newId } from "../ids"
import { now } from "../time"
import { LOCAL_PREFIX } from "./names"

export class Packages {
	constructor(private readonly lib: Library) {}

	get(id: string): Package {
		const row = this.lib.one("SELECT * FROM packages WHERE id = ?", id)
		if (!row) throw new UserError("パッケージが見つかりません。", 404)
		const releases = this.lib
			.all("SELECT * FROM releases WHERE package_id = ?", id)
			.map((r) => this.lib.releases.toRelease(r))
		const drafts = releases.filter((r) => r.state === "draft")
		const finalized = releases
			.filter((r) => r.state === "finalized")
			.sort((a, b) => compareVersions(b.version, a.version))
		return {
			id,
			productId: row.product_id,
			name: row.name,
			vpmName: row.vpm_name,
			published: !!row.published,
			shared: !!row.shared,
			migratedTo: row.migrated_to,
			avatars: this.lib
				.all(
					"SELECT v.name FROM package_avatars JOIN avatars v ON v.id = avatar_id WHERE package_id = ? ORDER BY v.name",
					id,
				)
				.map((a) => a.name),
			releases: [...drafts, ...finalized],
		}
	}

	list(productId: string): Package[] {
		return this.lib
			.all("SELECT id FROM packages WHERE product_id = ? ORDER BY shared, created_at", productId)
			.map((p) => this.get(p.id))
	}

	inUse(packageIds: string[], except: { productId?: string; releaseId?: string } = {}): boolean {
		return (
			!!packageIds.length &&
			!!this.lib.one(
				`SELECT 1 FROM releases r JOIN packages p ON p.id = r.package_id, json_each(r.deps) j
        WHERE j.key IN (SELECT vpm_name FROM packages WHERE id IN (SELECT value FROM json_each(?)))
        AND p.product_id IS NOT ? AND r.id IS NOT ? LIMIT 1`,
				JSON.stringify(packageIds),
				except.productId ?? null,
				except.releaseId ?? null,
			)
		)
	}

	create(productId: string, name: string, shared = false, id = newId()): string {
		this.lib.run(
			"INSERT INTO packages (id, product_id, name, vpm_name, shared, created_at) VALUES (?, ?, ?, ?, ?, ?)",
			id,
			productId,
			name,
			LOCAL_PREFIX + id,
			Number(shared),
			now(),
		)
		return id
	}

	patch(id: string, patch: { name?: string; published?: boolean; avatars?: string[] }): void {
		const current = this.get(id)
		transaction(this.lib.db, () => {
			this.lib.run(
				"UPDATE packages SET name = ?, published = ? WHERE id = ?",
				patch.name ?? current.name,
				Number(patch.published ?? current.published),
				id,
			)
			if (patch.avatars) this.lib.avatars.setPackage(id, patch.avatars)
		})
	}
}

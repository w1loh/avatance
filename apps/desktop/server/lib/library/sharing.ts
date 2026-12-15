import { rm } from "node:fs/promises"
import { guessName, nextPatch } from "@avatance/shared"
import type { Library } from "."
import { FIRST_VERSION, type Package, type Release } from "../../../shared/types"
import { transaction } from "../db"
import { UserError } from "../errors"
import { newId } from "../ids"
import { now } from "../time"
import type { Built } from "./builder"
import { LOCAL_PREFIX } from "./names"
import { latestRelease } from "./rules"

interface Planned {
	release: Release
	pkg: Package
	built: Built
}

export class Sharing {
	constructor(private readonly lib: Library) {}

	candidates(releaseId: string): { hash: string; name: string; packages: string[] }[] {
		const release = this.lib.releases.get(releaseId)
		return release.files
			.filter((f) => f.kind === "unity" && !f.inspection.vpm)
			.flatMap((file) => {
				const users = this.latestUsers(file.hash).filter((r) => r.pkg.id !== release.packageId)
				return users.length
					? [{ hash: file.hash, name: file.name, packages: users.map((r) => r.pkg.name) }]
					: []
			})
	}

	private latestUsers(hash: string): { release: Release; pkg: Package }[] {
		return this.lib
			.all(
				`SELECT DISTINCT r.package_id FROM release_files rf JOIN releases r ON r.id = rf.release_id
      JOIN packages p ON p.id = r.package_id
      WHERE rf.hash = ? AND rf.kind = 'unity' AND r.state = 'finalized' AND r.deleted_at IS NULL AND p.migrated_to IS NULL`,
				hash,
			)
			.map((row) => {
				const pkg = this.lib.packages.get(row.package_id)
				return { release: latestRelease(pkg.releases)!, pkg }
			})
			.filter(({ release }) => release.files.some((f) => f.hash === hash && f.kind === "unity"))
	}

	private draft(base: Omit<Release, "id" | "state" | "createdAt" | "finalizedAt" | "deletedAt">): Release {
		return { ...base, id: newId(), state: "draft", createdAt: now(), finalizedAt: null, deletedAt: null }
	}

	async share(hash: string): Promise<void> {
		const users = this.latestUsers(hash)
		const targets = users.filter((r) => !r.pkg.shared)
		const existing = users.find((r) => r.pkg.shared)
		if (!existing && targets.length < 2) throw new UserError("共有には2つ以上のパッケージでの使用が必要です。")
		const plans: Planned[] = []
		try {
			let shared = existing
			if (!shared) {
				const file = targets[0]!.release.files.find((f) => f.hash === hash)!
				const id = newId()
				const pkg: Package = {
					id,
					productId: targets[0]!.pkg.productId,
					name: guessName(file.name).base,
					vpmName: LOCAL_PREFIX + id,
					published: true,
					shared: true,
					migratedTo: null,
					avatars: [],
					releases: [],
				}
				const release = this.draft({
					packageId: id,
					label: guessName(file.name).label ?? "",
					version: FIRST_VERSION,
					revision: 0,
					deps: {},
					builtSha256: null,
					builtError: null,
					files: [file],
				})
				plans.push({ release, pkg, built: await this.lib.builder.build(release, pkg) })
				shared = { release, pkg }
			}
			for (const { release: target, pkg } of targets) {
				const release = this.draft({
					...target,
					version: nextPatch(
						target.version,
						pkg.releases.map((r) => r.version),
					),
					revision: target.revision + 1,
					deps: { ...target.deps, [shared.pkg.vpmName]: `>=${shared.release.version}` },
					builtSha256: null,
					builtError: null,
					files: target.files.filter((f) => f.hash !== hash),
				})
				plans.push({ release, pkg, built: await this.lib.builder.build(release, pkg) })
			}
			transaction(this.lib.db, () => {
				for (const plan of plans) this.commit(plan)
			})
		} catch (error) {
			for (const { release } of plans) await rm(this.lib.store.builtPath(release.id), { force: true })
			throw error
		}
	}

	private commit({ release, pkg, built }: Planned): void {
		if (pkg.shared && !pkg.releases.length) this.lib.packages.create(pkg.productId, pkg.name, true, pkg.id)
		if (
			this.lib.one(
				"SELECT 1 FROM releases WHERE package_id = ? AND version = ? AND state = 'finalized'",
				pkg.id,
				release.version,
			)
		)
			throw new UserError(`バージョン ${release.version} はすでに確定されています。`, 409)
		this.lib.builder.rename(pkg.id, built)
		this.lib.run(
			`INSERT INTO releases (id, package_id, label, version, state, revision, deps, built_sha256, created_at, finalized_at)
      VALUES (?, ?, ?, ?, 'finalized', ?, ?, ?, ?, ?)`,
			release.id,
			pkg.id,
			release.label,
			release.version,
			release.revision,
			JSON.stringify(release.deps),
			built.hash,
			release.createdAt,
			now(),
		)
		release.files.forEach((file, i) => this.lib.releases.addFile(release.id, file, i))
		this.lib.run("UPDATE products SET registered = 1 WHERE id = ?", pkg.productId)
	}
}

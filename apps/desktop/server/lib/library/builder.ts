import { existsSync } from "node:fs"
import type { Library } from "."
import { MAIN_PACKAGE, type Package, type Release } from "../../../shared/types"
import { buildPackage } from "../build"
import { transaction } from "../db"
import { UserError } from "../errors"
import { UNITY_VERSION, type VpmManifest } from "../inspect"
import type { ProgressLog } from "../progress"
import { alcomName, isLocalName } from "./names"

export interface ManifestSource {
	vpm: VpmManifest | null | undefined
	vpmName: string
	packageName: string
	shared: boolean
	avatars: string[]
	product: string
	shop: string
	label: string
	version: string
	deps: Record<string, string>
}

export function manifestOf(source: ManifestSource): VpmManifest {
	const { vpm, product, shop } = source
	if (vpm) return { ...vpm, displayName: alcomName(shop, vpm.displayName ?? vpm.name) }
	return {
		name: source.vpmName,
		displayName: alcomName(
			shop,
			source.shared
				? `（共有）${source.packageName}`
				: source.packageName === MAIN_PACKAGE
					? product
					: `${product} - ${source.packageName}`,
		),
		version: source.version,
		description: [
			source.label && `元の表記: ${source.label}`,
			source.avatars.length && `対応: ${source.avatars.join("、")}`,
		]
			.filter(Boolean)
			.join(" / "),
		unity: UNITY_VERSION,
		author: { name: shop || "不明" },
		vpmDependencies: source.deps,
	}
}

export interface Built {
	hash: string
	vpmName: string | null
}

export class ReleaseBuilder {
	constructor(private readonly lib: Library) {}

	manifest(release: Release, pkg: Package): VpmManifest {
		const product = this.lib.products.get(pkg.productId)
		return manifestOf({
			vpm: release.files.find((f) => f.hash === release.builtSha256)?.inspection.vpm,
			vpmName: pkg.vpmName,
			packageName: pkg.name,
			shared: pkg.shared,
			avatars: this.lib.labels.takesAvatars(product.categoryId) ? pkg.avatars : [],
			product: product.name,
			shop: product.shop,
			label: release.label,
			version: release.version,
			deps: release.deps,
		})
	}

	async build(release: Release, pkg: Package, progress?: ProgressLog): Promise<Built> {
		const unity = release.files.filter((f) => f.kind === "unity")
		if (!unity.length && !Object.keys(release.deps).length) throw new UserError("Unity 用のファイルがありません。")
		const broken = unity.find((f) => f.inspection.error)
		if (broken) throw new UserError(`${broken.name}: ${broken.inspection.error}`)
		const vpmFile = unity.find((f) => f.inspection.vpm)
		if (vpmFile) {
			const vpm = vpmFile.inspection.vpm!
			if (unity.length > 1)
				throw new UserError("VPM 形式の ZIP は、ほかの Unity 用ファイルとの併用が不可能です。")
			const claimed = this.lib.claimed(vpm.name)
			if (claimed) throw new UserError(claimed)
			if (vpm.version !== release.version)
				throw new UserError(`バージョンを、ZIP の中の表記（${vpm.version}）と一致させてください。`)
			if (vpm.name !== pkg.vpmName) this.checkRename(pkg.id, vpm.name)
			return { hash: vpmFile.hash, vpmName: vpm.name === pkg.vpmName ? null : vpm.name }
		}
		if (!isLocalName(pkg.vpmName))
			throw new UserError("このパッケージは VPM 形式で登録されています。別のパッケージとして登録してください。")
		return {
			hash: await buildPackage(this.lib.store, release.id, this.manifest(release, pkg), unity, progress),
			vpmName: null,
		}
	}

	private checkRename(packageId: string, vpmName: string): void {
		if (
			this.lib.one("SELECT 1 FROM packages WHERE vpm_name = ? AND id <> ?", vpmName, packageId) ||
			this.lib.one("SELECT 1 FROM indexes WHERE package_id = ?", vpmName)
		)
			throw new UserError(`同じパッケージ名（${vpmName}）がすでに登録されています。`)
		if (this.lib.one("SELECT 1 FROM releases WHERE package_id = ? AND state = 'finalized'", packageId))
			throw new UserError(
				"このパッケージには名前の異なるリリースがすでに存在します。別のパッケージとして登録してください。",
			)
	}

	rename(packageId: string, built: Built): void {
		if (!built.vpmName) return
		this.checkRename(packageId, built.vpmName)
		this.lib.run("UPDATE packages SET vpm_name = ? WHERE id = ?", built.vpmName, packageId)
	}

	async recheck(id: string): Promise<{ error: string | null }> {
		const release = this.lib.releases.get(id)
		if (release.state !== "finalized" || !release.builtError)
			throw new UserError("「Packages 導入不可」のリリースのみ再判定が可能です。", 409)
		try {
			const built = await this.build(release, this.lib.packages.get(release.packageId))
			transaction(this.lib.db, () => {
				this.rename(release.packageId, built)
				this.lib.run("UPDATE releases SET built_sha256 = ?, built_error = NULL WHERE id = ?", built.hash, id)
			})
			return { error: null }
		} catch (error) {
			if (!(error instanceof UserError)) throw error
			this.lib.run("UPDATE releases SET built_error = ? WHERE id = ?", error.message, id)
			return { error: error.message }
		}
	}

	async packageFile(id: string): Promise<string> {
		const row = this.lib.one(
			"SELECT r.built_sha256, EXISTS (SELECT 1 FROM release_files f WHERE f.release_id = r.id AND f.hash = r.built_sha256) direct FROM releases r WHERE r.id = ?",
			id,
		)
		if (!row) throw new UserError("リリースが見つかりません。", 404)
		if (row.direct) return this.lib.store.blobPath(row.built_sha256)
		const path = this.lib.store.builtPath(id)
		if (!existsSync(path)) {
			const release = this.lib.releases.get(id)
			const built = await this.build(release, this.lib.packages.get(release.packageId))
			transaction(this.lib.db, () => {
				this.rename(release.packageId, built)
				this.lib.run("UPDATE releases SET built_sha256 = ? WHERE id = ?", built.hash, id)
			})
		}
		return path
	}
}

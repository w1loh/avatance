import { randomUUID } from "node:crypto"
import { createReadStream } from "node:fs"
import { rm } from "node:fs/promises"
import type { Readable } from "node:stream"
import type { InstallPlan, InstallResult, SourceFile } from "../../../shared/types"
import { ZipReader } from "../archive"
import { UserError } from "../errors"
import { digestOf } from "../hash"
import type { Library } from "../library"
import { backupFolder, place, planPlacement, type Placement } from "../placement"
import type { ProgressLog } from "../progress"
import { extractAssets, type UnityAsset } from "../unitypackage"
import { readGuids, readPackages } from "./files"

type Pick = { hash: string; entries: string[] | null }
interface Origin {
	vpmName: string
	file: Pick & Omit<SourceFile, "ignored" | "createdAt" | "boothItemId">
	own: Pick[]
	others: Pick[]
	variants: Pick[]
}
export type InstallInput = { hash: string; entry: string; guids?: string[] } & (
	| { releaseId: string }
	| { packageId: string; version: string }
)
interface Draft {
	id: string
	projectId: string
	origins: Origin[]
	packages: string[]
	dir: string
	assets: UnityAsset[]
	signature: string
}
interface Target {
	name: string
	path: string
}
interface Host {
	closed: (id: string) => Promise<void>
	run: <T>(id: string, work: (place: Target, progress: ProgressLog) => Promise<T>) => Promise<T>
	setMistaken: (id: string, packageIds: string[], on: boolean) => void
}

const CHANGED = "プロジェクトの内容が変更されました。再度確認してください。"
const signatureOf = (items: Placement[]) => digestOf(items.map((i) => [i.guid, i.path, i.kind]))

export class Installer {
	private draft: Draft | null = null

	constructor(
		private readonly lib: Library,
		private readonly host: Host,
	) {}

	private origin(input: InstallInput): Origin {
		const missing = () => new UserError("導入対象の unitypackage が見つかりません。", 404)
		const picks = (rows: Record<string, any>[]): Pick[] =>
			rows.map((r) => ({ hash: r.hash, entries: r.entries ? JSON.parse(r.entries) : null }))
		const SOURCE = "SELECT rf.hash, rf.entries FROM release_files rf JOIN releases r ON r.id = rf.release_id"
		if ("releaseId" in input) {
			const release = this.lib.releases.get(input.releaseId)
			const file = release.files.find((f) => f.hash === input.hash && f.kind === "unity")
			const { productId } = this.lib.packages.get(release.packageId)
			if (release.state !== "finalized" || release.deletedAt || !file) throw missing()
			return {
				vpmName: this.lib.packages.get(release.packageId).vpmName,
				file,
				own: release.files.map((f) => ({ hash: f.hash, entries: null })),
				others: picks(
					this.lib.all(
						`${SOURCE} WHERE r.package_id = ? AND r.id <> ? AND r.state = 'finalized'`,
						release.packageId,
						release.id,
					),
				),
				variants: picks(
					this.lib.all(
						`${SOURCE} JOIN packages p ON p.id = r.package_id WHERE p.product_id = ? AND p.id <> ? AND r.state = 'finalized'`,
						productId,
						release.packageId,
					),
				),
			}
		}
		const { packageId, version, hash } = input
		const releases = this.lib
			.all(
				"SELECT r.version, r.files, i.product_id FROM index_releases r JOIN indexes i USING (package_id) WHERE r.package_id = ? AND r.blocked IS NULL",
				packageId,
			)
			.map((r) => ({
				version: r.version,
				productId: r.product_id,
				files: (JSON.parse(r.files) as { sha256: string }[]).map((f): Pick => ({
					hash: f.sha256,
					entries: null,
				})),
			}))
		const release = releases.find((r) => r.version === version)
		if (!release?.files.some((f) => f.hash === hash) || !this.lib.store.has(hash)) throw missing()
		return {
			vpmName: packageId,
			file: { ...this.lib.files.get(hash), entries: null },
			own: release.files,
			others: [
				...releases.filter((r) => r !== release).flatMap((r) => r.files),
				...picks(
					this.lib.all(
						`${SOURCE} JOIN packages p ON p.id = r.package_id WHERE p.migrated_to = ? AND r.state = 'finalized'`,
						release.productId,
					),
				),
			],
			variants: [],
		}
	}

	private assets(files: Pick[]): { guid: string; sha256: string }[] {
		return this.lib.all(
			`SELECT DISTINCT a.guid, a.sha256 FROM asset_index a JOIN json_each(?) f ON f.value->>'hash' = a.hash
      WHERE f.value->>'entries' IS NULL OR EXISTS (SELECT 1 FROM json_each(f.value->'entries') e WHERE e.value = a.entry)`,
			JSON.stringify(files),
		) as { guid: string; sha256: string }[]
	}

	private async compare(
		place: Target,
		origins: Origin[],
		assets: UnityAsset[],
		progress: ProgressLog,
	): Promise<{ items: Placement[]; leftover: string[] }> {
		const here = await readGuids(place.path, (total) => {
			progress.stage("素材の識別番号を照合", 50, 80, total)
			return () => progress.advance(1)
		})
		const others = this.assets(origins.flatMap((o) => o.others))
		const variants = this.assets(origins.flatMap((o) => o.variants))
		const old = new Set([...others, ...variants].map((o) => `${o.guid}/${o.sha256}`))
		progress.stage(
			"内容を比較",
			80,
			100,
			assets.reduce((n, a) => n + (here.has(a.guid) ? (a.assetSize ?? 0) : 0), 0),
		)
		const items = await planPlacement(
			place.path,
			assets,
			here,
			(guid, sha256) => old.has(`${guid}/${sha256}`),
			(size) => progress.advance(size),
		)
		const current = new Set(this.assets(origins.flatMap((o) => o.own)).map((r) => r.guid))
		const leftover = [...new Set(others.map((o) => o.guid))]
			.filter((guid) => !current.has(guid) && here.get(guid)?.startsWith("Assets/"))
			.map((guid) => here.get(guid)!)
		return { items, leftover: leftover.sort() }
	}

	async discard(): Promise<void> {
		const { draft } = this
		this.draft = null
		if (draft) await rm(draft.dir, { recursive: true, force: true }).catch(() => {})
	}

	async plan(id: string, inputs: InstallInput[]): Promise<InstallPlan> {
		const origins = inputs.map((input) => {
			const origin = this.origin(input)
			const { file } = origin
			if (
				!file.inspection.unityPackages.some((p) => p.path === input.entry) ||
				(file.entries && !file.entries.includes(input.entry))
			) {
				throw new UserError("導入対象の unitypackage が見つかりません。", 404)
			}
			return origin
		})
		await this.host.closed(id)
		return this.host.run(id, async (place, progress) => {
			await this.discard()
			const installed = new Set((await readPackages(place.path)).map((p) => p.name))
			if (origins.some((o) => installed.has(o.vpmName)))
				throw new UserError(
					"Packages に導入済みの商品が含まれています。Assets に導入する場合は、先に VCC・ALCOM で削除してください。",
					409,
				)
			await this.lib.assetIndex.index(progress)
			const dir = await this.lib.store.tempDir()
			try {
				progress.stage(
					"素材を展開",
					0,
					50,
					origins.reduce((n, o) => n + o.file.size, 0),
				)
				const watch = {
					read: (size: number) => progress.advance(size),
					found: (name: string) => progress.log(name),
				}
				const merged = new Map<string, UnityAsset>()
				for (const [i, input] of inputs.entries()) {
					const only = input.guids && new Set(input.guids)
					const blob = this.lib.store.blobPath(origins[i]!.file.hash)
					const extract = (source: Readable) => extractAssets(source, dir, `a${i}`, watch)
					const assets = await (input.entry
						? ZipReader.use(blob, async (zip) => extract(await zip.stream(zip.find(input.entry))))
						: extract(createReadStream(blob)))
					for (const asset of assets) if (!only || only.has(asset.guid)) merged.set(asset.guid, asset)
				}
				const assets = [...merged.values()]
				const { items, leftover } = await this.compare(place, origins, assets, progress)
				if (!items.length) throw new UserError("導入対象の素材がありません。")
				const draft: Draft = {
					id: randomUUID(),
					projectId: id,
					origins,
					packages: inputs.map((i) =>
						"releaseId" in i ? this.lib.releases.get(i.releaseId).packageId : i.packageId,
					),
					dir,
					assets,
					signature: signatureOf(items),
				}
				this.draft = draft
				return {
					id: draft.id,
					leftover,
					size: items.reduce((n, i) => n + (i.kind === "add" ? i.size : 0), 0),
					items: items
						.filter((i) => i.kind !== "folder")
						.map(({ path, kind }) => ({ path, kind }))
						.sort((a, b) => a.path.localeCompare(b.path, "ja", { numeric: true })),
				}
			} catch (error) {
				await rm(dir, { recursive: true, force: true }).catch(() => {})
				throw error
			}
		})
	}

	async install(id: string, planId: string, replace: "none" | "old" | "all"): Promise<InstallResult> {
		const { draft } = this
		if (!draft || draft.id !== planId || draft.projectId !== id) throw new UserError(CHANGED, 409)
		await this.host.closed(id)
		return this.host.run(id, async (target, progress) => {
			if (this.draft !== draft) throw new UserError(CHANGED, 409)
			const { items } = await this.compare(target, draft.origins, draft.assets, progress)
			if (signatureOf(items) !== draft.signature) throw new UserError(CHANGED, 409)
			await this.host.closed(id)
			const backup = backupFolder(this.lib.dataDir, target.name)
			progress.stage("プロジェクトに配置", 80, 100, items.length)
			const result = await place(
				target.path,
				items,
				(i) => replace === "all" || (replace === "old" && i.kind === "old"),
				backup,
				(item) => {
					progress.advance(1)
					progress.log(item.path)
				},
			)
			this.host.setMistaken(id, draft.packages, false)
			await this.discard()
			return { ...result, backup: result.replaced ? backup : null }
		})
	}
}

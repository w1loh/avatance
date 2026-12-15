import { createReadStream } from "node:fs"
import { rm } from "node:fs/promises"
import { join } from "node:path"
import { ZipReader } from "./archive"
import { UserError } from "./errors"
import { safeName } from "./extract"
import type { Library } from "./library"
import { listAssets, mergePackages, type PackageSource } from "./unitypackage"

export interface BundleItem {
	hash: string
	path: string
}

export class Bundler {
	private readonly listed = new Map<string, Promise<{ guid: string; path: string }[]>>()

	constructor(private readonly lib: Library) {}

	private source({ hash, path }: BundleItem): PackageSource {
		const file = this.lib.files.get(hash)
		if (!file.inspection.unityPackages.some((p) => p.path === path))
			throw new UserError("ファイルが見つかりません。", 404)
		const blob = this.lib.store.blobPath(hash)
		return path
			? (use) => ZipReader.use(blob, async (zip) => use(await zip.stream(zip.find(path))))
			: (use) => use(createReadStream(blob))
	}

	private assets(item: BundleItem): Promise<{ guid: string; path: string }[]> {
		const key = `${item.hash}/${item.path}`
		let found = this.listed.get(key)
		if (!found) {
			const source = this.source(item)
			found = new Promise((resolve, reject) => {
				source(async (stream) => resolve(await listAssets(stream))).catch(reject)
			})
			found.catch(() => this.listed.delete(key))
			this.listed.set(key, found)
		}
		return found
	}

	async duplicates(items: BundleItem[]): Promise<string[]> {
		const lists = await Promise.all(items.map((item) => this.assets(item)))
		const later = new Set<string>()
		const shadowed = new Set<string>()
		for (const list of lists.toReversed()) {
			for (const { guid, path } of list) if (later.has(guid)) shadowed.add(path)
			for (const { guid } of list) later.add(guid)
		}
		return [...shadowed].sort((a, b) => a.localeCompare(b, "ja", { numeric: true }))
	}

	async build(items: BundleItem[], name: string): Promise<string> {
		const sources = items.map((item) => this.source(item))
		const target = join(await this.lib.store.tempDir(), `${safeName(name)}.unitypackage`)
		try {
			await mergePackages(sources, target)
		} catch (error) {
			await rm(target, { force: true }).catch(() => {})
			throw error
		}
		return target
	}
}

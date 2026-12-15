import { downloadUrl } from "@avatance/shared"
import type { IndexFile, Waiting } from "../../shared/types"
import { assemblePackage } from "./build"
import { UserError } from "./errors"
import { digestOf } from "./hash"
import type { Indexes } from "./indexes"
import type { Library } from "./library"
import { VpmListing } from "./listing"

const FILE_TIMEOUT = 30 * 60_000

interface Job {
	promise: Promise<string>
	status: Waiting
}

const CANCELLED = "取り消しました。"

export class Delivery {
	readonly vpm: VpmListing
	private readonly jobs = new Map<string, Job>()
	private queue: Promise<unknown> = Promise.resolve()
	private readonly cancelled = new Set<Waiting>()
	private expecting: {
		file: IndexFile
		owner: Waiting
		resolve: () => void
		reject: (error: Error) => void
	} | null = null

	constructor(
		private readonly lib: Library,
		private readonly indexes: Indexes,
		private readonly openUrl: (url: string) => void,
		private readonly timeout = FILE_TIMEOUT,
	) {
		this.vpm = new VpmListing(lib)
		lib.files.onFile.add((hash) => {
			if (this.expecting?.file.sha256 === hash) this.expecting.resolve()
		})
	}

	request(vpmName: string, version: string): Promise<string> {
		const found = this.vpm.find(vpmName, version)
		if (!found) return Promise.reject(new UserError("パッケージが見つかりません。", 404))
		const { source } = found
		if ("releaseId" in source) return this.lib.builder.packageFile(source.releaseId)
		const { manifest, files } = source
		const key = digestOf([vpmName, version, manifest, files.map((f) => f.sha256)]).slice(0, 32)
		return this.start(
			{ key, packageId: vpmName, name: manifest.displayName ?? vpmName, version, total: files.length },
			async (status) => {
				await this.collect(files, status)
				return assemblePackage(
					this.lib,
					`index-${key}`,
					manifest,
					files.map((f) => f.sha256),
				)
			},
		)
	}

	fetch(packageId: string, version: string): void {
		const { name, files } = this.indexes.release(packageId, version)
		const key = digestOf(["fetch", packageId, version, files.map((f) => f.sha256)]).slice(0, 32)
		this.start({ key, packageId, name, version, total: files.length }, async (status) => {
			await this.collect(files, status)
			return ""
		}).catch(() => {})
	}

	private start(
		job: Omit<Waiting, "received" | "current" | "error">,
		work: (status: Waiting) => Promise<string>,
	): Promise<string> {
		const { key } = job
		const running = this.jobs.get(key)
		if (running && !running.status.error) return running.promise
		const status: Waiting = { ...job, received: 0, current: null, error: null }
		const promise = work(status)
		this.jobs.set(key, { promise, status })
		promise.then(
			() => {
				this.jobs.delete(key)
				this.cancelled.delete(status)
			},
			(error) => {
				this.cancelled.delete(status)
				status.current = null
				status.error = error instanceof UserError ? error.message : "準備に失敗しました。"
			},
		)
		return promise
	}

	waiting(): Waiting[] {
		return [...this.jobs.values()].map((job) => job.status)
	}

	dismiss(key: string): void {
		const job = this.jobs.get(key)
		if (!job) return
		if (job.status.error) this.jobs.delete(key)
		else if (this.expecting?.owner === job.status) this.expecting.reject(new UserError(CANCELLED))
		else this.cancelled.add(job.status)
	}

	isExpecting(fileId: string): boolean {
		return this.expecting?.file.fileId === fileId
	}

	downloaded(fileId: string, hash: string): void {
		if (this.expecting?.file.fileId === fileId && this.expecting.file.sha256 !== hash) {
			this.expecting.reject(
				new UserError(
					"ダウンロードしたファイルが配布インデックスの記録と一致しません。販売者に確認してください。",
				),
			)
		}
	}

	private async collect(files: IndexFile[], status: Waiting): Promise<void> {
		for (const file of files) {
			if (!this.lib.store.has(file.sha256)) {
				const turn = this.queue.then(() => {
					if (this.cancelled.has(status)) throw new UserError(CANCELLED)
					return this.lib.store.has(file.sha256) ? undefined : this.receive(file, status)
				})
				this.queue = turn.catch(() => {})
				await turn
				status.current = null
			}
			status.received++
		}
		if (this.cancelled.has(status)) throw new UserError(CANCELLED)
	}

	private receive(file: IndexFile, status: Waiting): Promise<void> {
		const url = downloadUrl(file.fileId)
		return new Promise<void>((resolve, reject) => {
			const timer = setTimeout(
				() =>
					this.expecting?.reject(
						new UserError(
							"ダウンロードを受信できませんでした。BOOTH へのログインと拡張の動作を確認してください。",
						),
					),
				this.timeout,
			)
			const finish = () => {
				clearTimeout(timer)
				this.expecting = null
			}
			this.expecting = {
				file,
				owner: status,
				resolve: () => {
					finish()
					resolve()
				},
				reject: (error) => {
					finish()
					reject(error)
				},
			}
			status.current = file.fileId
			this.openUrl(url)
		})
	}
}

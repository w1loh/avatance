import type { BuildProgress, PortraitOffer, PortraitTarget } from "../../../shared/types"
import type { ProjectAvatars } from "./avatars"

interface Host {
	readonly busy: boolean
	present: () => Promise<string[]>
	isResting: () => Promise<boolean>
	progress: (id: string, after: number) => BuildProgress
}

export const NOTHING: PortraitOffer = { target: null, left: 0, scan: null }

export class Portraits {
	private readonly offered = new Set<string>()
	private waiting = new Set<string>()
	private total = 0

	constructor(
		private readonly avatars: ProjectAvatars,
		private readonly host: Host,
	) {}

	follow(scans: Map<string, Promise<unknown>>): void {
		const waiting = new Set(scans.keys())
		this.offered.clear()
		this.waiting = waiting
		this.total = waiting.size
		for (const [id, scan] of scans) scan.catch(() => {}).finally(() => waiting.delete(id))
	}

	async hasUndrawn(): Promise<boolean> {
		return !this.host.busy && this.undrawn(await this.host.present()).length > 0
	}

	async offer(hurry: boolean): Promise<PortraitOffer> {
		if (hurry && (this.host.busy || this.waiting.size)) return { ...NOTHING, scan: this.scan() }
		if (!hurry && !(await this.host.isResting())) return NOTHING
		const found = this.undrawn(await this.host.present())
		const [next] = found
		if (!next) return NOTHING
		this.offered.add(next.stamp)
		return { ...NOTHING, target: { projectId: next.projectId, avatar: next.avatar }, left: found.length }
	}

	private undrawn(ids: string[]): (PortraitTarget & { stamp: string })[] {
		return ids
			.flatMap((projectId) =>
				this.avatars.stored(projectId).map((avatar, position) => ({
					projectId,
					avatar,
					position,
					stamp: `${projectId} ${avatar.saved} ${avatar.key}`,
				})),
			)
			.filter(({ avatar, stamp }) => !avatar.fresh && !this.offered.has(stamp))
			.sort((a, b) => Number(a.position > 0) - Number(b.position > 0))
	}

	private scan(): NonNullable<PortraitOffer["scan"]> {
		const { total, waiting } = this
		const done = total - waiting.size
		const current = Math.max(0, ...[...waiting].map((id) => this.host.progress(id, 0).percent))
		return { done, total, percent: total ? (done * 100 + current) / total : 100 }
	}
}

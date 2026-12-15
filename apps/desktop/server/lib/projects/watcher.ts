import { existsSync, type FSWatcher, watch } from "node:fs"

const IGNORED = /(^|[\\/])\.|~([\\/]|$)/

interface Entry {
	watcher: FSWatcher
	expire?: NodeJS.Timeout
	quiet?: NodeJS.Timeout
}

export class Watcher {
	quiet = 3000
	life = 30_000
	private readonly entries = new Map<string, Entry>()

	constructor(private readonly changed: (id: string) => void) {}

	keep(id: string, dir: string): void {
		let entry = this.entries.get(id)
		if (!entry) {
			if (!existsSync(dir)) return
			const watcher = watch(dir, { recursive: true }, (_, name) => {
				if (name && IGNORED.test(name)) return
				const live = this.entries.get(id)
				if (!live) return
				clearTimeout(live.quiet)
				live.quiet = setTimeout(() => this.changed(id), this.quiet)
			})
			watcher.on("error", () => this.stop(id))
			watcher.unref()
			entry = { watcher }
			this.entries.set(id, entry)
		}
		clearTimeout(entry.expire)
		entry.expire = setTimeout(() => this.stop(id), this.life)
		entry.expire.unref()
	}

	stop(id?: string): void {
		for (const [key, entry] of this.entries) {
			if (id && key !== id) continue
			clearTimeout(entry.expire)
			clearTimeout(entry.quiet)
			entry.watcher.close()
			this.entries.delete(key)
		}
	}
}

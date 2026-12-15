import type { BuildProgress } from "../../shared/types"

export const NO_PROGRESS: BuildProgress = { label: "", percent: 0, seq: 0, lines: [] }
const MAX_LINES = 200

export class ProgressLog {
	private label = ""
	private from = 0
	private to = 0
	private total = 1
	private done = 0
	private seq = 0
	private readonly lines: string[] = []

	stage(label: string, from: number, to: number, total: number): void {
		Object.assign(this, { label, from, to, total: Math.max(1, total), done: 0 })
		this.log(`> ${label}`)
	}

	advance(amount: number): void {
		this.done += amount
	}

	log(line: string): void {
		this.seq++
		this.lines.push(line)
		if (this.lines.length > MAX_LINES) this.lines.shift()
	}

	read(after: number): BuildProgress {
		const count = Math.min(this.seq - after, this.lines.length)
		return {
			label: this.label,
			seq: this.seq,
			lines: count > 0 ? this.lines.slice(-count) : [],
			percent: Math.floor(this.from + (this.to - this.from) * Math.min(1, this.done / this.total)),
		}
	}
}

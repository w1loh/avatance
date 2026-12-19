import { cpus } from "node:os"

const sample = () =>
	cpus().reduce(
		(sum, { times: t }) => ({ idle: sum.idle + t.idle, all: sum.all + t.user + t.nice + t.sys + t.idle + t.irq }),
		{ idle: 0, all: 0 },
	)

export async function cpuLoad(ms = 1000): Promise<number> {
	const before = sample()
	await new Promise((resolve) => setTimeout(resolve, ms))
	const after = sample()
	const all = after.all - before.all
	return all > 0 ? 1 - (after.idle - before.idle) / all : 0
}

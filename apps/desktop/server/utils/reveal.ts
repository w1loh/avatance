import type { Reveal } from "~~/shared/types"

let pending: Reveal | null = null

export function takeReveal(): Reveal | null {
	const taken = pending
	pending = null
	return taken
}

export function requestReveal(reveal: Reveal): void {
	pending = reveal
	if (process.env.AVATANCE_PARENT) process.stdout.write("show\n")
}

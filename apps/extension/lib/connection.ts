import { callPaired, isUnreachable } from "./app"
import type { Status, Trouble } from "./messages"
import { flush } from "./sender"
import { load } from "./storage"

const LAUNCH_WAIT = 60_000
const WARNED = "warned"

export async function reach(path: string, body: unknown): Promise<boolean> {
	try {
		await callPaired(path, body)
		return true
	} catch (error) {
		if (isUnreachable(error)) return false
		throw error
	}
}

export async function hello(always: boolean): Promise<Trouble | null> {
	if (!(await load("token"))) return null
	try {
		await callPaired("ping", {})
		await browser.storage.session.remove(WARNED)
		return null
	} catch (error) {
		const warned = (await browser.storage.session.get(WARNED))[WARNED]
		if (warned && !always) return null
		await browser.storage.session.set({ [WARNED]: true })
		return { text: (error as Error).message, launch: isUnreachable(error) }
	}
}

export async function waitForApp(): Promise<boolean> {
	const limit = Date.now() + LAUNCH_WAIT
	while (Date.now() < limit) {
		if (await reach("ping", {})) {
			await flush()
			return true
		}
		await new Promise((resolve) => setTimeout(resolve, 1000))
	}
	return false
}

export async function status(): Promise<Status> {
	const paired = !!(await load("token"))
	let message = ""
	let connected = false
	if (paired) {
		try {
			await callPaired("ping", {})
			connected = true
			await flush()
			message = await load("lastError")
		} catch (error) {
			message = (error as Error).message
		}
	}
	return { paired, connected, pending: (await load("pending")).length, message }
}

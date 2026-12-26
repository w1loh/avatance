import type { DownloadResponse } from "@avatance/shared"
import { callPaired } from "./app"
import { updateFile } from "./deck"
import { TONES } from "./palette"
import { isFinal, Queue } from "./queue"
import { load, save } from "./storage"
import { supply } from "./supply"

export const RETRY = "retry"

export const queue = new Queue({ get: () => load("pending"), set: (pending) => save({ pending }) }, async (item) => {
	try {
		const result = await callPaired<DownloadResponse>("download", item)
		await updateFile(item.fileId, {
			step: result.ignored ? "ignored" : (result.state ?? "saved"),
			...(result.file ? { hash: result.file.hash } : {}),
		})
		await supply(result.wanted, true)
	} catch (error) {
		await updateFile(
			item.fileId,
			isFinal(error) ? { step: "failed", error: (error as Error).message } : { step: "waiting" },
		)
		throw error
	}
})

export async function flush() {
	const result = await queue.flush()
	await browser.action.setBadgeText({ text: result.left ? String(result.left) : result.errors.length ? "!" : "" })
	await browser.action.setBadgeBackgroundColor({ color: TONES.error.color })
	await save({ lastError: result.errors[0] ?? "" })
	if (!result.left) await browser.alarms.clear(RETRY)
	else if (!(await browser.alarms.get(RETRY))) await browser.alarms.create(RETRY, { periodInMinutes: 1 })
	return result
}

export const flushPending = async () => {
	if ((await load("pending")).length) await flush()
}

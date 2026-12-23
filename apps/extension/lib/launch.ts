import { LAUNCH_URL } from "./app"
import { ask } from "./messages"

export function launchApp(): Promise<boolean> {
	location.href = LAUNCH_URL
	return ask({ type: "launch" }).catch(() => false)
}

export async function withApp(send: () => Promise<boolean>): Promise<void> {
	if (await send().catch(() => true)) return
	if (await launchApp()) await send().catch(() => {})
}

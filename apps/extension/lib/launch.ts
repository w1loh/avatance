import { LAUNCH_URL } from "./app"
import { ask } from "./messages"

export async function withApp(send: () => Promise<boolean>): Promise<void> {
	if (await send().catch(() => true)) return
	location.href = LAUNCH_URL
	if (await ask({ type: "launch" }).catch(() => false)) await send().catch(() => {})
}

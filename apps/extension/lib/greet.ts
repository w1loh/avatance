import { launchApp } from "./launch"
import { ask, type Trouble } from "./messages"
import { notify } from "./ui"

const LIFE = 10_000

function warn({ text, launch }: Trouble, recovered?: () => void): void {
	const start = async () => {
		toast.remove()
		if (await launchApp()) recovered?.()
	}
	const toast = launch
		? notify(`${text.replace(/。$/, "")}・起動する`, "warn", () => void start(), "Avatance を起動")
		: notify(text, "warn")
	setTimeout(() => toast.remove(), LIFE)
}

export async function greet(always = false, recovered?: () => void): Promise<boolean> {
	const trouble = await ask({ type: "hello", always }).catch(() => null)
	if (trouble) warn(trouble, recovered)
	return !!trouble
}

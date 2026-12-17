import type { Outcome } from "~/types"

let notices: ReturnType<typeof useToast> | undefined

interface ToastAction {
	label: string
	run: () => unknown
}

function toast(text: string, error = false, action?: ToastAction) {
	if (!notices) return
	const { id } = notices.add({
		title: text,
		icon: error ? "i-lucide-circle-alert" : "i-lucide-check",
		color: error ? "error" : "neutral",
		duration: error || action ? 10_000 : 4000,
		actions: action && [
			{
				label: action.label,
				color: "neutral",
				variant: "link",
				class: "text-inverted underline hover:text-inverted active:text-inverted",
				onClick: () => action.run(),
			},
		],
		orientation: "horizontal",
		close: false,
		onClick: () => notices?.remove(id),
	})
}

const failure = (error: unknown) =>
	toast(error instanceof ApiError ? error.message : "予期しないエラーが発生しました。", true)

async function tryRead<T>(run: () => Promise<T>): Promise<Outcome<T>> {
	try {
		return { ok: true, value: await run() }
	} catch (error) {
		failure(error)
		return { ok: false }
	}
}

async function attempt<T>(run: () => Promise<T>, done?: string): Promise<Outcome<T>> {
	const result = await tryRead(run)
	await useSync().sync()
	if (result.ok && done) toast(done)
	return result
}

export const useNotice = () => ({
	toast,
	attempt,
	tryRead,
	useNotices(toaster: ReturnType<typeof useToast>) {
		notices = toaster
	},
})

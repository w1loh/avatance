import type { Token } from "marked"
import type { MarkdownRequest } from "~/workers/markdown"

const TIMEOUT = 3000

export function useMarkdown(request: MarkdownRequest) {
	const tokens = shallowRef<Token[] | null>(null)
	const failed = ref(false)
	const worker = new Worker(new URL("../workers/markdown.ts", import.meta.url), { type: "module" })
	const timer = setTimeout(() => finish(null), TIMEOUT)

	function stop() {
		clearTimeout(timer)
		worker.terminate()
	}
	function finish(result: Token[] | null) {
		stop()
		tokens.value = result
		failed.value = !result
	}
	worker.onerror = () => finish(null)
	worker.onmessage = ({ data }: MessageEvent<Token[] | null>) => finish(data)
	worker.postMessage(request)
	onBeforeUnmount(stop)

	return { tokens, failed }
}

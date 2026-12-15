import type { Domain } from "~~/shared/types"

interface LiveOptions {
	domains: readonly Domain[]
	key?: () => unknown
	failed?: (error: Error) => void
	fresh?: () => boolean
}

export function useLive<T>(fetch: () => Promise<T>, { domains, key, failed, fresh }: LiveOptions) {
	const { toast } = useNotice()
	const data = shallowRef<T | null>(null)
	let latest = 0
	async function load() {
		const run = ++latest
		try {
			const next = await fetch()
			if (run === latest) data.value = share(data.value, next)
		} catch (error) {
			if (run !== latest) return
			if (failed) failed(error as Error)
			else toast((error as Error).message, true)
		}
	}
	watch([() => key?.(), revisionOf(domains)], () => fresh?.() || load(), { immediate: true })
	return { data, load }
}

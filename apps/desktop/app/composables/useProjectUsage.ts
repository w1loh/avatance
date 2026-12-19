const usage = shallowRef<Map<string, string[]>>(new Map())
let started = false

async function load() {
	const found = await api<Record<string, string[]>>("GET", "/projects/usage").catch(() => null)
	if (found) usage.value = new Map(Object.entries(found))
}

export function useProjectUsage() {
	return {
		usage,
		need() {
			if (started) return
			started = true
			void load()
			watch(projectRevision, () => void load())
		},
	}
}

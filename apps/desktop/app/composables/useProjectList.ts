import type { ProjectSummary } from "~~/shared/types"

const SORTS = [
	{ label: "名前順", value: "name" },
	{ label: "更新が多い順", value: "updates" },
	{ label: "照合が新しい順", value: "scanned" },
	{ label: "照合が古い順", value: "stale" },
]
const text = new Intl.Collator("ja", { numeric: true }).compare
const ORDERS: Record<string, (a: ProjectSummary, b: ProjectSummary) => number> = {
	name: (a, b) => text(a.name, b.name),
	updates: (a, b) => (b.updates ?? -1) - (a.updates ?? -1),
	scanned: (a, b) => text(b.scannedAt ?? "", a.scannedAt ?? ""),
	stale: (a, b) => text(a.scannedAt ?? "", b.scannedAt ?? ""),
}
const POLL = 2000

export function useProjectList(query: Ref<string>, active: () => boolean) {
	const { attempt, toast } = useNotice()
	const projects = shallowRef<ProjectSummary[] | null>(null)
	const problem = ref<string | null>(null)
	const sort = ref(localStorage.getItem("projectSort") ?? "name")
	watch(sort, (value) => localStorage.setItem("projectSort", value))

	const shown = computed(() => {
		const words = query.value.toLowerCase().split(/\s+/).filter(Boolean)
		const order = ORDERS[sort.value] ?? ORDERS.name!
		return (
			projects.value
				?.filter((p) =>
					words.every((word) =>
						`${p.name} ${p.path} ${p.note} ${p.avatars.join(" ")}`.toLowerCase().includes(word),
					),
				)
				.sort((a, b) => Number(b.favorite) - Number(a.favorite) || order(a, b) || ORDERS.name!(a, b)) ?? []
		)
	})

	async function load() {
		const read = async (query: string) => {
			const result = await api<{ projects: ProjectSummary[]; error: string | null }>("GET", `/projects${query}`)
			projects.value = result.projects
			problem.value = result.error
		}
		try {
			await read("")
			await read("?running=1")
		} catch (error) {
			toast((error as Error).message, true)
		}
	}
	watch(active, (on) => on && load(), { immediate: true })
	watch(revisionOf(["projects", "library", "indexes"]), () => active() && load())

	const scanning = computed(() => !!projects.value?.some((p) => p.busy))
	let poll: ReturnType<typeof setTimeout> | undefined
	watch(scanning, function follow(on) {
		clearTimeout(poll)
		if (on && active()) poll = setTimeout(() => load().then(() => follow(scanning.value)), POLL)
	})
	onBeforeUnmount(() => clearTimeout(poll))

	async function scanAll() {
		const result = await attempt(() => api<{ count: number }>("POST", "/projects/scan"))
		if (result.ok && result.value.count) await load()
	}

	return { projects, problem, shown, sort, sorts: SORTS, scanning, load, scanAll }
}

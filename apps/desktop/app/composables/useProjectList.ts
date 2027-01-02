import type { ProjectSummary } from "~~/shared/types"

const SORTS = [
	{ label: "名前順", value: "name" },
	{ label: "更新が多い順", value: "updates" },
	{ label: "照合が新しい順", value: "scanned" },
	{ label: "照合が古い順", value: "stale" },
	{ label: "最終更新日が新しい順", value: "modified" },
	{ label: "作成日が新しい順", value: "created" },
	{ label: "作成日が古い順", value: "oldest" },
	{ label: "Unity バージョンが新しい順", value: "unity" },
]
const ALL = "all"
const text = new Intl.Collator("ja", { numeric: true }).compare
const ORDERS: Record<string, (a: ProjectSummary, b: ProjectSummary) => number> = {
	name: (a, b) => text(a.name, b.name),
	updates: (a, b) => (b.updates ?? -1) - (a.updates ?? -1),
	scanned: (a, b) => text(b.scannedAt ?? "", a.scannedAt ?? ""),
	stale: (a, b) => text(a.scannedAt ?? "", b.scannedAt ?? ""),
	modified: (a, b) => text(b.modifiedAt ?? "", a.modifiedAt ?? ""),
	created: (a, b) => text(b.createdAt ?? "", a.createdAt ?? ""),
	oldest: (a, b) => text(a.createdAt ?? "\uffff", b.createdAt ?? "\uffff"),
	unity: (a, b) => text(b.unity, a.unity),
}
const ofKind = (kind: string) => (p: ProjectSummary) => kind === ALL || (p.kind ?? "none") === kind
const POLL = 2000

export function useProjectList(query: Ref<string>, active: () => boolean) {
	const { attempt, toast } = useNotice()
	const { hurry } = usePortraitRush()
	const projects = shallowRef<ProjectSummary[] | null>(null)
	const problem = ref<string | null>(null)
	const sort = ref(localStorage.getItem("projectSort") ?? "name")
	watch(sort, (value) => localStorage.setItem("projectSort", value))
	const chosen = ref(localStorage.getItem("projectKind") ?? ALL)
	watch(chosen, (value) => localStorage.setItem("projectKind", value))

	const found = computed(() => {
		const words = query.value.toLowerCase().split(/\s+/).filter(Boolean)
		return (
			projects.value?.filter((p) =>
				words.every((word) =>
					`${p.name} ${p.path} ${p.note} ${p.avatars.join(" ")}`.toLowerCase().includes(word),
				),
			) ?? []
		)
	})
	const kinds = computed(() => [
		{ value: ALL, label: "すべて", icon: "i-lucide-boxes", count: found.value.length },
		...PROJECT_KINDS.filter(({ value }) => projects.value?.some(ofKind(value))).map((kind) => ({
			...kind,
			count: found.value.filter(ofKind(kind.value)).length,
		})),
	])
	const kind = computed({
		get: () => (kinds.value.some(({ value }) => value === chosen.value) ? chosen.value : ALL),
		set: (value) => {
			chosen.value = value
		},
	})
	const shown = computed(() => {
		const order = ORDERS[sort.value] ?? ORDERS.name!
		return found.value
			.filter(ofKind(kind.value))
			.sort((a, b) => Number(b.favorite) - Number(a.favorite) || order(a, b) || ORDERS.name!(a, b))
	})

	async function read(query = "") {
		try {
			const result = await api<{ projects: ProjectSummary[]; error: string | null }>("GET", `/projects${query}`)
			projects.value = result.projects
			problem.value = result.error
		} catch (error) {
			toast((error as Error).message, true)
		}
	}
	async function load() {
		await read()
		await read("?running=1")
	}
	watch(active, (on) => on && load(), { immediate: true })

	const scanning = computed(() => !!projects.value?.some((p) => p.busy))
	watch(projectRevision, () => active() && !scanning.value && read())
	let poll: ReturnType<typeof setTimeout> | undefined
	watch(scanning, function follow(on) {
		clearTimeout(poll)
		if (on && active()) poll = setTimeout(() => read().then(() => follow(scanning.value)), POLL)
	})
	onBeforeUnmount(() => clearTimeout(poll))

	async function scanAll() {
		const result = await attempt(() => api<{ count: number }>("POST", "/projects/scan"))
		if (!result.ok) return
		hurry()
		await read()
	}

	return { projects, problem, shown, sort, sorts: SORTS, kind, kinds, scanning, load, scanAll }
}

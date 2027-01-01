import type { Ref } from "vue"
import type { InstallItem, InstallPlan, InstallResult, ProjectSummary } from "~~/shared/types"
import type { InstallRequest } from "~/types"
import type { InstallableRelease, UnitySource } from "~/utils/releases"
import type { InstallGroup } from "./useInstallSelection"

export type InstallKind = InstallItem["kind"]
export type InstallCounts = Record<InstallKind, number>

interface Selection {
	chosen: Readonly<Ref<{ group: InstallGroup; release: InstallableRelease; source: UnitySource }[]>>
	pairs: Readonly<Ref<{ hash: string; path: string }[]>>
	pairsKey: Readonly<Ref<string>>
	names: Readonly<Ref<string[]>>
}

const EMPTY: InstallCounts = { add: 0, same: 0, old: 0, edited: 0, managed: 0, conflict: 0, folder: 0 }

export function useInstallPlan(
	request: InstallRequest,
	project: Ref<string>,
	target: Readonly<Ref<ProjectSummary | undefined>>,
	{ chosen, pairs, pairsKey, names }: Selection,
) {
	const { installRequest } = useRequests()
	const { openProject } = useNav()
	const { toast } = useNotice()
	const { installUnity, sendBundle } = useUnity()
	const duplicates = ref<string[] | null>([])
	const mode = ref<"closed" | "open" | "crowded" | null>(null)
	const plan = shallowRef<InstallPlan | null>(null)
	const replace = ref<"none" | "old" | "all">("none")
	const busy = ref<"" | "plan" | "install" | "send">("")
	const problem = ref("")

	const counts = computed(() => {
		const found = { ...EMPTY }
		for (const item of plan.value?.items ?? []) found[item.kind]++
		return found
	})
	const writes = computed(() => {
		const { add, old, edited } = counts.value
		return add + (replace.value === "all" ? old + edited : replace.value === "old" ? old : 0)
	})

	let checking = 0
	watch(pairsKey, async () => {
		const id = ++checking
		if (pairs.value.length < 2) {
			duplicates.value = []
			return
		}
		duplicates.value = null
		try {
			const found = (await api<{ duplicates: string[] }>("POST", "/unity/bundle/check", { items: pairs.value }))
				.duplicates
			if (id === checking) duplicates.value = found
		} catch (error) {
			if (id !== checking) return
			duplicates.value = []
			problem.value = (error as Error).message
		}
	})
	watch([project, pairsKey], () => {
		plan.value = null
		mode.value = null
		problem.value = ""
	})

	async function run(kind: "plan" | "install" | "send", work: () => Promise<void>) {
		busy.value = kind
		problem.value = ""
		try {
			await work()
		} catch (error) {
			problem.value = (error as Error).message
		}
		busy.value = ""
	}
	const start = () =>
		run("plan", async () => {
			mode.value = (
				await api<{ state: "closed" | "open" | "crowded" }>("GET", `/projects/${project.value}/state`)
			).state
			if (mode.value === "open" && !request.guids) return send()
			if (mode.value !== "closed") return
			replace.value = request.guids ? "all" : "none"
			plan.value = await api<InstallPlan>("POST", `/projects/${project.value}/plan`, {
				items: chosen.value.map(({ release, source }) => ({
					...release.target,
					hash: source.hash,
					entry: source.entry,
					...(request.guids ? { guids: request.guids } : {}),
				})),
			})
			if (!request.guids && !needsReview(plan.value)) await install()
		})
	const send = () =>
		run("send", async () => {
			const [first] = pairs.value
			const name = names.value.length > 1 ? `${names.value[0]}ほか${names.value.length - 1}件` : names.value[0]!
			const done =
				pairs.value.length === 1
					? await installUnity(first!.hash, first!.path)
					: await sendBundle(pairs.value, name)
			if (done) installRequest.value = null
		})
	const install = () =>
		run("install", async () => {
			const id = project.value
			try {
				const result = await api<InstallResult>("POST", `/projects/${id}/install`, {
					planId: plan.value!.id,
					replace: replace.value,
				})
				toast(
					`「${target.value!.name}」に${result.added}件を追加${result.replaced ? `し、${result.replaced}件を上書き` : ""}しました。`,
				)
				installRequest.value = null
				openProject(id)
			} catch (error) {
				plan.value = null
				throw error
			}
		})
	function back() {
		plan.value = null
		mode.value = null
	}

	return { duplicates, mode, plan, replace, busy, problem, counts, writes, start, install, back }
}

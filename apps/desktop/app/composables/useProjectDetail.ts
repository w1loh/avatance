import type { BuildProgress, ProjectDetail } from "~~/shared/types"

const RECENT = 60_000
const BEAT = 5000
const STEP = 500
const IDLE = 1500

const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms))

export function useProjectDetail(id: () => string, failed: (error: Error) => void) {
	const { attempt } = useNotice()
	const detail = shallowRef<ProjectDetail | null>(null)
	const progress = shallowRef<BuildProgress | null>(null)
	let stopped = false
	let following: Promise<void> | null = null
	let beat: ReturnType<typeof setInterval> | undefined

	async function load() {
		detail.value = share(detail.value, await api<ProjectDetail>("GET", `/projects/${id()}`))
	}
	async function track() {
		while (!stopped) {
			await wait(STEP)
			const next = await api<BuildProgress>("GET", `/projects/${id()}/progress`)
			if (next.seq) {
				if (next.label) progress.value = next
				continue
			}
			await load()
			if (!detail.value!.scanning) break
			await wait(IDLE)
		}
	}
	function follow() {
		following ??= track().finally(() => {
			following = null
			progress.value = null
		})
		return following
	}
	async function scan() {
		progress.value = { label: "照合を開始", percent: 0, seq: 0, lines: [] }
		await attempt(async () => {
			await api("POST", `/projects/${id()}/scan`)
			await follow()
		})
		progress.value = null
	}
	async function heartbeat() {
		if (stopped || progress.value || !detail.value || detail.value.project.missing) return
		const answer = await api<{ scanning: boolean; scannedAt: string | null }>(
			"POST",
			`/projects/${id()}/watch`,
		).catch(() => null)
		if (!answer || progress.value || stopped) return
		if (answer.scanning) await follow().catch(() => {})
		else if (answer.scannedAt !== detail.value.project.scannedAt) await load().catch(() => {})
	}

	onMounted(async () => {
		beat = setInterval(heartbeat, BEAT)
		try {
			await load()
			const { project, scanning } = detail.value!
			if (project.missing) return
			void heartbeat()
			if (scanning) await follow()
			else if (!project.scannedAt || Date.now() - Date.parse(project.scannedAt) > RECENT) await scan()
		} catch (error) {
			if (!stopped) failed(error as Error)
		}
	})
	watch(revisionOf(["projects", "library"]), () => {
		if (detail.value && !following) load().catch(() => {})
	})
	onBeforeUnmount(() => {
		stopped = true
		clearInterval(beat)
	})

	return { detail, progress, follow, scan }
}

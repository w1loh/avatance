import { avatarDetector } from "@avatance/shared"
import type { AppState, Domain, Pulse, Reveal, Revisions, Waiting } from "~~/shared/types"

const STATE_DOMAINS: readonly Domain[] = ["library", "indexes", "settings"]
const INTERVAL = 2000

const state = shallowRef<AppState | null>(null)
const revisions = shallowRef<Revisions | null>(null)
const waiting = shallowRef<Waiting[]>([])
const reveal = shallowRef<Reveal | null>(null)
const offline = ref<string | null>(null)
const silent = ref(false)
const products = computed(() => state.value?.products ?? [])
const byId = computed(() => new Map(products.value.map((p) => [p.id, p])))
const live = computed(() => products.value.filter((p) => !p.deletedAt && !p.hidden))
const manual = computed(() => products.value.filter((p) => p.kind === "manual" && !p.deletedAt))
const avatarNames = computed(() => state.value?.avatars.map((a) => a.name) ?? [])
const tagNames = computed(() => state.value?.tags.map((t) => t.name) ?? [])
const detectAvatars = computed(() => avatarDetector(state.value?.avatars ?? []))
let timer: ReturnType<typeof setInterval> | undefined
let running: Promise<void> | null = null
let queued: Promise<void> | null = null

const product = (id: string | null | undefined) => byId.value.get(id ?? "")

async function refresh() {
	const next = share(state.value, await api<AppState>("GET", "/state"))
	state.value = next
	waiting.value = share(waiting.value, next.waiting)
	revisions.value = share(revisions.value, next.revisions)
	offline.value = null
}

async function pulse() {
	try {
		const result = await api<Pulse>("GET", "/pulse")
		waiting.value = share(waiting.value, result.waiting)
		const known = state.value?.revisions
		if (offline.value || !known || STATE_DOMAINS.some((d) => result.revisions[d] !== known[d])) await refresh()
		else revisions.value = share(revisions.value, result.revisions)
		if (result.reveal) reveal.value = result.reveal
		if (result.silent) silent.value = true
	} catch (error) {
		offline.value = (error as Error).message
	}
}

function sync(): Promise<void> {
	if (queued) return queued
	if (running)
		return (queued = running.then(() => {
			queued = null
			return sync()
		}))
	running = pulse().finally(() => {
		running = null
	})
	return running
}

export const revisionOf = (domains: readonly Domain[]) => () => domains.map((d) => revisions.value?.[d] ?? 0).join()
export const projectRevision = revisionOf(["projects", "library", "indexes"])

export const useSync = () => ({
	state,
	revisions,
	waiting,
	reveal,
	offline,
	silent,
	products,
	live,
	manual,
	avatarNames,
	tagNames,
	detectAvatars,
	product,
	refresh,
	sync,
	start() {
		void sync()
		timer ??= setInterval(sync, INTERVAL)
	},
	stop() {
		clearInterval(timer)
		timer = undefined
	},
})

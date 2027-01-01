import type { PackedRecording } from "~~/shared/types"
import { arrange, MOTIONS, type Motion } from "~/utils/motions"
import { loadKayKit, loadRecording, unpack, type Recording } from "~/utils/recording"
import type { MotionMessage, PackedMotion } from "~/workers/motion"

export interface ListedMotion extends Motion {
	own: boolean
	hidden: boolean
}

export interface MotionSource {
	listed: Readonly<Ref<ListedMotion[]>>
	recordingOf: (motion: ListedMotion) => Promise<Recording>
}

const MAX_SIZE = 256 * 1024 * 1024
const recordings = new Map<string, Promise<Recording>>()

const listed = computed<ListedMotion[]>(() => {
	const { state } = useSync()
	const { order, hidden } = state.value!.settings.motions
	const own = state.value!.motions.map(({ id, name, still }) => ({ id, label: name, still, own: true }))
	const all = [...MOTIONS.map((motion) => ({ ...motion, own: false })), ...own]
	return arrange(all, order).map((motion) => ({ ...motion, hidden: hidden.includes(motion.id) }))
})
const motions = computed(() => listed.value.filter(({ hidden }) => !hidden))

function convert(file: File): Promise<PackedMotion[]> {
	if (file.size > MAX_SIZE) return Promise.reject(new ApiError("ファイルが大きすぎます。"))
	const worker = new Worker(new URL("../workers/motion.ts", import.meta.url), { type: "module" })
	const { promise, resolve, reject } = Promise.withResolvers<PackedMotion[]>()
	worker.onerror = () => reject(new ApiError("ファイルを読み取れませんでした。"))
	worker.onmessage = ({ data }: MessageEvent<MotionMessage>) =>
		"error" in data ? reject(new ApiError(data.error)) : resolve(data.motions)
	worker.postMessage(file)
	return promise.finally(() => worker.terminate())
}

const save = async (motions: PackedMotion[]) => (await api<{ ids: string[] }>("POST", "/motions", { motions })).ids
const load = async (file: File) => save(await convert(file))

function recordingOf({ id, own, pack }: ListedMotion): Promise<Recording> {
	if (!own) return pack === "kaykit" ? loadKayKit(id) : loadRecording()
	let found = recordings.get(id)
	if (!found) {
		found = api<PackedRecording>("GET", `/motions/${id}`).then((packed) => unpack(id, packed))
		recordings.set(id, found)
		found.catch(() => recordings.delete(id))
	}
	return found
}

const arrangeMotions = (order: string[]) => useNotice().attempt(() => api("POST", "/motions/layout", { order }))

const showMotion = ({ id }: ListedMotion, shown: boolean) =>
	useNotice().attempt(() => api("POST", "/motions/layout", { [shown ? "show" : "hide"]: id }))

async function renameMotion({ id, label }: ListedMotion, value: string) {
	const name = value.trim()
	if (name && name !== label) await useNotice().attempt(() => api("PATCH", `/motions/${id}`, { name }))
}

async function removeMotion({ id, label }: ListedMotion) {
	if (!(await useModals().ask(`「${label}」を削除します。`, "削除"))) return
	const done = await useNotice().attempt(() => api("DELETE", `/motions/${id}`), `「${label}」を削除しました。`)
	if (done.ok) recordings.delete(id)
}

export const useMotions = () => ({
	listed,
	motions,
	convert,
	save,
	load,
	recordingOf,
	arrangeMotions,
	showMotion,
	renameMotion,
	removeMotion,
})

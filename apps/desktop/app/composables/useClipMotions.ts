import { CONTROLLER, type ControllerMotions } from "~~/shared/types"
import { unpack, type Recording } from "~/utils/recording"
import type { PackedMotion } from "~/workers/motion"
import type { FileNode } from "./useFileTree"

const EMPTY: Recording = { roles: [], limbs: {}, takes: new Map() }

export function useClipMotions({ file, path, pack, name }: FileNode) {
	const { convert, save } = useMotions()
	const listed = shallowRef<ListedMotion[]>([])
	const problem = ref("")
	const note = ref("")
	const packed = new Map<string, Promise<PackedMotion>>()
	const query = (at: string) => new URLSearchParams({ path: at, ...(pack === null ? {} : { package: pack }) })
	const motionOf = (id: string, label: string): ListedMotion => ({ id, label, own: true, hidden: false })

	async function read(id: string): Promise<PackedMotion> {
		const response = await fetch(`/api/files/${file.hash}/model?${query(id)}`)
		if (!response.ok)
			throw new ApiError(
				(await response.json().catch(() => null))?.error?.message ?? "ファイルを読み取れませんでした。",
			)
		const [motion] = await convert(new File([await response.blob()], id.split("/").at(-1) || name))
		return motion!
	}
	function packedOf(id: string) {
		let found = packed.get(id)
		if (!found) {
			found = read(id)
			packed.set(id, found)
			found.catch(() => packed.delete(id))
		}
		return found
	}
	async function recordingOf({ id }: ListedMotion): Promise<Recording> {
		problem.value = ""
		try {
			const { recording, still } = await packedOf(id)
			if (still) listed.value = listed.value.map((motion) => (motion.id === id ? { ...motion, still } : motion))
			return unpack(id, recording)
		} catch (error) {
			problem.value = error instanceof ApiError ? error.message : "ファイルを読み取れませんでした。"
			return EMPTY
		}
	}
	async function open() {
		if (!CONTROLLER.test(name)) {
			listed.value = [motionOf(path, name.replace(/\.\w+$/, ""))]
			return
		}
		try {
			const found = await api<ControllerMotions>("GET", `/files/${file.hash}/controller?${query(path)}`)
			const labels = new Map<string, string>()
			for (const { state, path: clip } of found.clips) {
				const { label } = assetChoice(clip, 0)
				if (!labels.has(clip))
					labels.set(
						clip,
						state && state.toLowerCase() !== label.toLowerCase() ? `${state}（${label}）` : label,
					)
			}
			listed.value = [...labels].map(([id, label]) => motionOf(id, label))
			note.value = [
				found.others && `表情など、体の動きではないもの ${found.others}件`,
				found.missing && `この unitypackage に入っていないもの ${found.missing}件`,
			]
				.filter(Boolean)
				.join("、")
			if (!labels.size) problem.value = "再生できる体の動きが入っていません。"
		} catch (error) {
			problem.value = (error as Error).message
		}
	}
	const keep = async ({ id, label }: ListedMotion) => save([{ ...(await packedOf(id)), name: label }])

	return { listed, recordingOf, problem, note, open, keep }
}

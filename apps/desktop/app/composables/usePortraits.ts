import type { Portrait, PortraitOffer, PortraitTarget, ProjectAvatar } from "~~/shared/types"

const POLL = 30_000
const NEXT = 3000
const STEP = 1000
const REST = 60_000
const INPUTS = ["pointerdown", "pointermove", "wheel", "keydown"] as const

const drawing = ref(0)
interface Rush {
	label: string
	percent: number
}
const rush = shallowRef<Rush | null>(null)
let images = 0

export function usePortraitDrawing() {
	onMounted(() => drawing.value++)
	onBeforeUnmount(() => drawing.value--)
}

export const savePortrait = (projectId: string, { key, saved }: ProjectAvatar, portrait: Portrait) =>
	api("POST", `/projects/${projectId}/avatars/picture`, { key, saved, ...portrait }).catch(() => {})

export const usePortraitRush = () => ({
	rush: readonly(rush),
	hurry() {
		images = 0
		rush.value = { label: "照合を開始しています", percent: 0 }
	},
})

function rushOf({ target, left, scan }: PortraitOffer): Rush | null {
	if (scan)
		return {
			label: `プロジェクトを照合しています（${scan.done} / ${scan.total}）`,
			percent: Math.floor(scan.percent / 2),
		}
	if (!target) return null
	images = Math.max(images, left)
	const done = images - left
	return {
		label: `アバターの画像を作成しています（${done} / ${images}）`,
		percent: Math.floor(50 + (done / images) * 50),
	}
}

export function useIdlePortraits() {
	const target = shallowRef<PortraitTarget | null>(null)
	let touched = Date.now()
	let timer: ReturnType<typeof setTimeout> | undefined
	let seeking = false
	let stopped = false
	const touch = () => {
		touched = Date.now()
	}
	const isResting = () => Date.now() - touched > REST
	function wait(ms: number) {
		clearTimeout(timer)
		if (!stopped) timer = setTimeout(seek, ms)
	}
	async function ask(): Promise<PortraitTarget | null> {
		const hurry = !!rush.value
		if (drawing.value || !(hurry || isResting())) return null
		const offer = await api<PortraitOffer>("POST", "/projects/portrait", { hurry }).catch(() => null)
		if (hurry) rush.value = offer && rushOf(offer)
		return offer?.target ?? null
	}
	async function seek() {
		if (seeking || target.value) return
		seeking = true
		const found = await ask()
		seeking = false
		if (stopped) return
		target.value = found
		if (!found) wait(rush.value ? STEP : POLL)
	}
	async function finish(portrait: Portrait | null) {
		const { projectId, avatar } = target.value!
		if (portrait) await savePortrait(projectId, avatar, portrait)
		target.value = null
		wait(rush.value ? 0 : NEXT)
	}
	watch(
		() => !!rush.value,
		(on) => on && wait(0),
	)
	onMounted(() => {
		for (const name of INPUTS) addEventListener(name, touch, { passive: true, capture: true })
		wait(POLL)
	})
	onBeforeUnmount(() => {
		stopped = true
		clearTimeout(timer)
		for (const name of INPUTS) removeEventListener(name, touch, { capture: true })
	})
	return { target, finish }
}

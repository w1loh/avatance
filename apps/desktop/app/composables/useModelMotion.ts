import { frameOf, type Actor, type BoundClip } from "~/utils/clip"
import { rigOf, type Rig } from "~/utils/humanoid"
import { restPose } from "~/utils/matrix"
import type { Model } from "~/utils/mesh"
import { MOTIONS, poseOf } from "~/utils/motions"
import type { Viewer } from "~/utils/viewer"

const STILL = 0.1

export function useModelMotion(viewer: () => Viewer | undefined, paint: () => void) {
	const clips = shallowRef<BoundClip[]>([])
	const posable = ref(false)
	const motion = ref<string | null>(null)
	const clip = ref<number | null>(null)
	const playing = ref(false)
	const chosenMotion = computed(() => MOTIONS.find(({ id }) => id === motion.value))
	const chosenClip = computed(() => (clip.value === null ? undefined : clips.value[clip.value]))
	const movingMotion = computed(() => (chosenMotion.value?.period ?? 0) > 0)
	const movingClip = computed(() => (chosenClip.value?.length ?? 0) > STILL)
	const moving = computed(() => movingMotion.value || movingClip.value)
	const calm = matchMedia("(prefers-reduced-motion: reduce)")
	let rig: Rig | null = null
	let actors: Actor[] = []
	let bones = 0
	let time = 0
	let last = 0
	let frame = 0

	function applyMotion() {
		const chosen = chosenMotion.value
		viewer()?.setBones(
			rig && chosen ? poseOf(rig, chosen, chosen.period ? time % chosen.period : 0) : restPose(bones),
		)
	}
	function applyClip() {
		const length = chosenClip.value?.length ?? 0
		if (actors.length)
			viewer()?.setFrame(frameOf(actors, chosenClip.value, movingClip.value ? time % length : length))
	}
	function tick(now: number) {
		time += Math.min((now - last) / 1000, 0.1)
		last = now
		if (movingMotion.value) applyMotion()
		if (movingClip.value) applyClip()
		paint()
		frame = requestAnimationFrame(tick)
	}
	function load(model: Model, cast: Actor[], found: BoundClip[]) {
		rig = rigOf(model.bones)
		posable.value = rig !== null
		bones = model.bones.length
		actors = cast
		clips.value = found
		applyClip()
	}

	watch([motion, clip], () => {
		time = 0
		applyMotion()
		applyClip()
		paint()
		playing.value = moving.value && !calm.matches
	})
	watch(playing, (on) => {
		cancelAnimationFrame(frame)
		if (!on) return
		last = performance.now()
		frame = requestAnimationFrame(tick)
	})
	onBeforeUnmount(() => cancelAnimationFrame(frame))

	return { load, clips, posable, motion, clip, playing, moving }
}

import type { ListedMotion, MotionSource } from "~/composables/useMotions"
import { adjust, frameOf, type Actor, type BoundClip, type Edits } from "~/utils/clip"
import { follow, rigOf, type Rig } from "~/utils/humanoid"
import { restPose } from "~/utils/matrix"
import type { Model } from "~/utils/mesh"
import { poseAt, spread } from "~/utils/pose"
import type { Recording } from "~/utils/recording"
import type { ModelStats } from "~/utils/stats"
import type { Layer } from "~/utils/viewer"

const STILL = 0.1

export interface Figure {
	layer: Layer
	model: Model
	actors: Actor[]
	clips: BoundClip[]
	edits?: Edits
	stats?: ModelStats
}

export function shownParts({ actors }: Figure, edits?: Edits): boolean[] {
	const frame = frameOf(actors)
	return (edits ? adjust(frame, actors, edits) : frame).shown
}

export function useModelMotion(paint: () => void, { listed, recordingOf }: MotionSource = useMotions()) {
	const { tryRead } = useNotice()
	const clips = shallowRef<BoundClip[]>([])
	const posable = ref(false)
	const motion = ref<string | null>(null)
	const clip = ref<number | null>(null)
	const playing = ref(false)
	const chosenMotion = computed(() => listed.value.find(({ id }) => id === motion.value))
	const chosenClip = computed(() => (clip.value === null ? undefined : clips.value[clip.value]))
	const movingMotion = computed(() => !!chosenMotion.value && !chosenMotion.value.arm && !chosenMotion.value.still)
	const movingClip = computed(() => (chosenClip.value?.length ?? 0) > STILL)
	const moving = computed(() => movingMotion.value || movingClip.value)
	const calm = matchMedia("(prefers-reduced-motion: reduce)")
	const rigs = new Map<Figure, Rig | null>()
	let lead: Figure | null = null
	let recording: Recording | null = null
	let time = 0
	let last = 0
	let frame = 0

	function applyMotion(figures: Iterable<Figure> = rigs.keys()) {
		const master = lead && rigs.get(lead)
		const chosen = chosenMotion.value
		const pose = master && chosen ? poseAt(master, chosen, recording, time) : null
		for (const figure of figures) {
			const rig = rigs.get(figure)
			figure.layer.setBones(pose && rig ? spread(rig, pose) : restPose(figure.model.bones.length))
		}
	}
	async function record(chosen: ListedMotion) {
		const found = await tryRead(() => recordingOf(chosen))
		if (!found.ok || motion.value !== chosen.id) return
		recording = found.value
		applyMotion()
		paint()
	}
	function dress(figure: Figure) {
		const { layer, actors, edits } = figure
		if (!actors.length) return
		const own = figure === lead ? chosenClip.value : undefined
		const length = own?.length ?? 0
		const now = frameOf(actors, own, movingClip.value ? time % length : length)
		layer.setFrame(edits ? adjust(now, actors, edits) : now)
	}
	const applyClip = () => lead && dress(lead)
	function tick(now: number) {
		time += Math.min((now - last) / 1000, 0.1)
		last = now
		if (movingMotion.value) applyMotion()
		if (movingClip.value) applyClip()
		paint()
		frame = requestAnimationFrame(tick)
	}
	function follows(figure: Figure | null) {
		lead = figure
		const rig = figure && rigOf(figure.model.bones)
		for (const one of rigs.keys()) rigs.set(one, rig && (one === lead ? rig : follow(rig, one.model.bones)))
		posable.value = !!rig
		clips.value = figure?.clips ?? []
		clip.value = null
		applyMotion()
	}
	function add(figure: Figure, leads: boolean) {
		const rig = lead && rigs.get(lead)
		rigs.set(figure, rig ? follow(rig, figure.model.bones) : null)
		if (leads) follows(figure)
		else applyMotion([figure])
		dress(figure)
	}
	function remove(figure: Figure) {
		rigs.delete(figure)
		if (figure === lead) follows(null)
	}

	watch([motion, clip], () => {
		time = 0
		const chosen = chosenMotion.value
		if (chosen && !chosen.arm && !recording?.takes.has(chosen.id)) void record(chosen)
		applyMotion()
		applyClip()
		paint()
		playing.value = moving.value && !calm.matches
	})
	watch(moving, (on) => {
		if (!on) playing.value = false
	})
	watch(playing, (on) => {
		cancelAnimationFrame(frame)
		if (!on) return
		last = performance.now()
		frame = requestAnimationFrame(tick)
	})
	onBeforeUnmount(() => {
		cancelAnimationFrame(frame)
		rigs.clear()
	})

	return { add, remove, dress, clips, posable, motion, clip, playing, moving }
}

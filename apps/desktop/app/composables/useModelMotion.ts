import type { ListedMotion, MotionSource } from "~/composables/useMotions"
import { isSameFrame, poseOf, type Actor, type BoundClip, type Edits, type Frame } from "~/utils/clip"
import { follow, rigOf, type Rig } from "~/utils/humanoid"
import { restPose } from "~/utils/matrix"
import type { Model } from "~/utils/mesh"
import { closeupOfFace } from "~/utils/portrait"
import { poseAt, spread } from "~/utils/pose"
import type { Rule } from "~/utils/reaction"
import { newReactor, type Reactor } from "~/utils/reactor"
import type { Recording } from "~/utils/recording"
import type { ModelStats } from "~/utils/stats"
import type { Layer } from "~/utils/viewer"

const STILL = 0.1

export interface Figure {
	layer: Layer
	model: Model
	actors: Actor[]
	clips: BoundClip[]
	rules?: Rule[]
	edits?: Edits
	stats?: ModelStats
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
	const movingMotion = computed(() => !!chosenMotion.value && !chosenMotion.value.still)
	const movingClip = computed(() => (chosenClip.value?.length ?? 0) > STILL)
	const moving = computed(() => movingMotion.value || movingClip.value)
	const calm = matchMedia("(prefers-reduced-motion: reduce)")
	const rigs = new Map<Figure, Rig | null>()
	const frames = shallowReactive(new Map<Figure, Frame>())
	let order: Figure[] = []
	let react: Reactor | null = null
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
			figure.layer.setBones(
				rig && (pose || rig.snaps.size) ? spread(rig, pose) : restPose(figure.model.bones.length),
			)
		}
	}
	async function record(chosen: ListedMotion) {
		const found = await tryRead(() => recordingOf(chosen))
		if (!found.ok || motion.value !== chosen.id) return
		recording = found.value
		applyMotion()
		paint()
	}
	function regroup() {
		const worn = [...rigs.keys()].filter(({ actors }) => actors.length)
		order = worn.sort((a, b) => Number(b === lead) - Number(a === lead))
		react = order.length ? newReactor(order) : null
		dress()
	}
	function dress() {
		if (!react) return
		const length = chosenClip.value?.length ?? 0
		const posed = order.map((figure) =>
			figure === lead
				? poseOf(figure.actors, chosenClip.value, movingClip.value ? time % length : length)
				: poseOf(figure.actors),
		)
		for (const [i, frame] of react(posed).frames.entries()) {
			const figure = order[i]!
			figure.layer.setFrame(frame)
			if (playing.value && movingClip.value) continue
			const before = frames.get(figure)
			if (!before || !isSameFrame(before, frame)) frames.set(figure, frame)
		}
	}
	function tick(now: number) {
		time += Math.min((now - last) / 1000, 0.1)
		last = now
		if (movingMotion.value) applyMotion()
		if (movingClip.value) dress()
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
		regroup()
	}
	function remove(figure: Figure) {
		rigs.delete(figure)
		frames.delete(figure)
		if (figure === lead) follows(null)
		regroup()
	}

	watch([motion, clip], () => {
		time = 0
		const chosen = chosenMotion.value
		if (chosen && !recording?.takes.has(chosen.id)) void record(chosen)
		applyMotion()
		dress()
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

	function face() {
		const rig = lead && rigs.get(lead)
		return rig ? closeupOfFace(lead!.model, rig) : null
	}

	return { add, remove, dress, face, frames, clips, posable, motion, clip, playing, moving }
}

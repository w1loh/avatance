<script setup lang="ts">
import type { FileNode } from "~/composables/useFileTree"
import type { Model } from "~/utils/fbx"
import { viewer, type Projection, type ViewMode } from "~/utils/viewer"
import type { ModelMessage, ModelRequest } from "~/workers/model"

const props = defineProps<{ node: FileNode }>()
const canvas = useTemplateRef("canvas")
const progress = ref<number | null>(0)
const problem = ref("")
const ready = ref(false)
const coloring = ref<string | null>(null)
const mode = ref<ViewMode>("color")
const projection = ref<Projection>("iso")
const PROJECTIONS = [
	["iso", "平行投影"],
	["persp", "透視投影"],
] as const
let view: ReturnType<typeof viewer> | undefined
let start = { yaw: 0, pitch: 0, distance: 0, target: [0, 0, 0] }
let frame = 0
const orientation = ref({ yaw: 0, pitch: 0 })

const worker = new Worker(new URL("../workers/model.ts", import.meta.url), { type: "module" })
const query = new URLSearchParams({ path: props.node.path })
if (props.node.pack !== null) query.set("package", props.node.pack)
const base = `/api/files/${props.node.file.hash}/model`

const label = computed(() =>
	problem.value ? problem.value : progress.value === null ? "形状を解析しています" : `読み込み中 ${progress.value}%`,
)

function paint() {
	cancelAnimationFrame(frame)
	frame = requestAnimationFrame(() => {
		const el = canvas.value
		if (!view || !el) return
		const [r, g, b] = getComputedStyle(el)
			.color.match(/[\d.]+/g)!
			.map(Number)
		view.setInk([r! / 255, g! / 255, b! / 255])
		view.setMode(mode.value)
		view.setProjection(projection.value)
		view.draw()
		const { yaw, pitch } = view.camera
		if (orientation.value.yaw !== yaw || orientation.value.pitch !== pitch) orientation.value = { yaw, pitch }
	})
}

function show(model: Model) {
	if (!model.lines.length) {
		problem.value = "表示できる形状がありません"
		return
	}
	try {
		view = viewer(canvas.value!, model)
		start = { ...view.camera }
		ready.value = true
		paint()
	} catch (error) {
		problem.value = (error as Error).message
	}
}

worker.onmessage = ({ data }: MessageEvent<ModelMessage>) => {
	switch (data.type) {
		case "progress":
			progress.value = data.total ? Math.floor((data.loaded / data.total) * 100) : 0
			break
		case "parsing":
			progress.value = null
			break
		case "model":
			show(data.model)
			coloring.value = "色を読み込んでいます"
			break
		case "looks":
			view?.setLooks(new Map(data.looks))
			paint()
			break
		case "textures":
			coloring.value = `テクスチャを読み込んでいます ${data.done}/${data.total}`
			break
		case "texture":
			view?.setTexture(data.index, data.image)
			paint()
			break
		case "error":
			problem.value = data.message
		// falls through
		case "end":
			coloring.value = null
			worker.terminate()
	}
}
const request: ModelRequest = { model: `${base}?${query}`, look: `${base}/look?${query}` }
worker.postMessage(request)
watch([mode, projection], paint)

const resize = new ResizeObserver(([entry]) => {
	const el = canvas.value
	if (!el || !entry) return
	const box = entry.devicePixelContentBoxSize?.[0]
	el.width = Math.max(1, box ? box.inlineSize : Math.round(entry.contentRect.width * devicePixelRatio))
	el.height = Math.max(1, box ? box.blockSize : Math.round(entry.contentRect.height * devicePixelRatio))
	paint()
})
onMounted(() => resize.observe(canvas.value!))
const themes = new MutationObserver(paint)
onMounted(() => themes.observe(document.documentElement, { attributeFilter: ["class"] }))

const LIMIT = Math.PI / 2
let drag: { x: number; y: number } | null = null
function down(event: PointerEvent) {
	if (!view) return
	drag = { x: event.clientX, y: event.clientY }
	;(event.currentTarget as HTMLElement).setPointerCapture(event.pointerId)
}
function move(event: PointerEvent) {
	if (!drag || !view) return
	const [dx, dy] = [event.clientX - drag.x, event.clientY - drag.y]
	drag = { x: event.clientX, y: event.clientY }
	if (event.shiftKey) pan(dx, dy)
	else turn(dx * 0.01, dy * 0.01)
}
function turn(yaw: number, pitch: number) {
	if (!view) return
	look(view.camera.yaw + yaw, view.camera.pitch + pitch)
}
function look(yaw: number, pitch: number) {
	if (!view) return
	view.camera.yaw = yaw
	view.camera.pitch = Math.min(LIMIT, Math.max(-LIMIT, pitch))
	paint()
}
function pan(dx: number, dy: number) {
	view?.pan(dx, dy)
	paint()
}
function zoom(event: WheelEvent) {
	if (!view) return
	view.camera.distance = Math.min(
		start.distance * 4,
		Math.max(start.distance * 0.1, view.camera.distance * Math.exp(event.deltaY * 0.001)),
	)
	paint()
}
function reset() {
	if (!view) return
	Object.assign(view.camera, { ...start, target: [...start.target] })
	paint()
}
const ARROWS: Record<string, [number, number]> = {
	ArrowLeft: [-1, 0],
	ArrowRight: [1, 0],
	ArrowUp: [0, -1],
	ArrowDown: [0, 1],
}
function key(event: KeyboardEvent) {
	const arrow = ARROWS[event.key]
	if (event.key === "Home") reset()
	else if (arrow && event.shiftKey) pan(arrow[0] * 20, arrow[1] * 20)
	else if (arrow) turn(arrow[0] * 0.15, arrow[1] * 0.15)
	else return
	event.preventDefault()
}

onBeforeUnmount(() => {
	worker.terminate()
	resize.disconnect()
	themes.disconnect()
	cancelAnimationFrame(frame)
	view?.dispose()
})
</script>

<template>
	<div class="model">
		<canvas
			ref="canvas"
			:tabindex="ready ? 0 : -1"
			role="img"
			:aria-label="`${node.name} の形状。ドラッグか矢印キーで回転、Shift を押しながらで移動、ホイールで拡大縮小、ダブルクリックか Home キーで元に戻します`"
			@pointerdown="down"
			@pointermove="move"
			@pointerup="drag = null"
			@pointercancel="drag = null"
			@wheel.prevent="zoom"
			@dblclick="reset"
			@keydown="key"
		/>
		<div v-if="ready" class="tools">
			<div class="flex" role="group" aria-label="投影">
				<UButton
					v-for="[value, text] in PROJECTIONS"
					:key="value"
					size="xs"
					color="neutral"
					variant="outline"
					active-variant="soft"
					:active="projection === value"
					:aria-pressed="projection === value"
					@click="projection = value"
					>{{ text }}</UButton
				>
			</div>
			<UButton
				size="xs"
				color="neutral"
				variant="outline"
				icon="i-lucide-grid-3x3"
				active-variant="soft"
				:active="mode === 'wire'"
				:aria-pressed="mode === 'wire'"
				@click="mode = mode === 'wire' ? 'color' : 'wire'"
				>ワイヤーフレーム</UButton
			>
		</div>
		<ViewGizmo v-if="ready" v-bind="orientation" @look="look" />
		<span v-if="ready && coloring" class="loading" role="status">{{ coloring }}</span>
		<div v-if="!ready" class="state" :role="problem ? 'alert' : 'status'">
			<UProgress v-if="!problem" :model-value="progress" size="xs" :aria-label="label" />
			<span>{{ label }}</span>
		</div>
	</div>
</template>

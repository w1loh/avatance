<script setup lang="ts">
import type { FileNode } from "~/composables/useFileTree"
import type { Model } from "~/utils/fbx"
import { viewer, type ViewMode } from "~/utils/viewer"
import type { ModelMessage, ModelRequest } from "~/workers/model"

const props = defineProps<{ node: FileNode }>()
const canvas = useTemplateRef("canvas")
const progress = ref<number | null>(0)
const problem = ref("")
const ready = ref(false)
const coloring = ref<string | null>(null)
const mode = ref<ViewMode>("color")
let view: ReturnType<typeof viewer> | undefined
let start = { yaw: 0, pitch: 0, distance: 0 }
let frame = 0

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
		view.draw()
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
watch(mode, paint)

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

let drag: { x: number; y: number } | null = null
function down(event: PointerEvent) {
	if (!view) return
	drag = { x: event.clientX, y: event.clientY }
	;(event.currentTarget as HTMLElement).setPointerCapture(event.pointerId)
}
function move(event: PointerEvent) {
	if (!drag || !view) return
	turn((event.clientX - drag.x) * 0.01, (event.clientY - drag.y) * 0.01)
	drag = { x: event.clientX, y: event.clientY }
}
function turn(yaw: number, pitch: number) {
	if (!view) return
	view.camera.yaw += yaw
	view.camera.pitch = Math.min(1.5, Math.max(-1.5, view.camera.pitch + pitch))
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
	Object.assign(view.camera, start)
	paint()
}
function key(event: KeyboardEvent) {
	const step = 0.15
	const moves: Record<string, [number, number]> = {
		ArrowLeft: [-step, 0],
		ArrowRight: [step, 0],
		ArrowUp: [0, -step],
		ArrowDown: [0, step],
	}
	if (event.key === "Home") reset()
	else if (moves[event.key]) turn(...moves[event.key]!)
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
			:aria-label="`${node.name} の形状。ドラッグか矢印キーで回転、ホイールで拡大縮小、ダブルクリックか Home キーで元に戻します`"
			@pointerdown="down"
			@pointermove="move"
			@pointerup="drag = null"
			@pointercancel="drag = null"
			@wheel.prevent="zoom"
			@dblclick="reset"
			@keydown="key"
		/>
		<UButton
			v-if="ready"
			class="mode"
			size="xs"
			color="neutral"
			variant="outline"
			icon="i-lucide-grid-3x3"
			:aria-pressed="mode === 'wire'"
			@click="mode = mode === 'wire' ? 'color' : 'wire'"
			>ワイヤーフレーム</UButton
		>
		<span v-if="ready && coloring" class="loading" role="status">{{ coloring }}</span>
		<div v-if="!ready" class="state" :role="problem ? 'alert' : 'status'">
			<UProgress v-if="!problem" :model-value="progress" size="xs" :aria-label="label" />
			<span>{{ label }}</span>
		</div>
	</div>
</template>

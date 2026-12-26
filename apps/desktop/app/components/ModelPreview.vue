<script setup lang="ts">
import type { FileNode } from "~/composables/useFileTree"
import type { Model } from "~/utils/fbx"
import { viewer, type Projection, type Viewer, type ViewMode } from "~/utils/viewer"
import type { ModelMessage, ModelRequest } from "~/workers/model"

const props = defineProps<{ node: FileNode }>()
const canvas = useTemplateRef("canvas")
const gizmo = useTemplateRef("gizmo")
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
let view: Viewer | undefined
let frame = 0
const orbit = useOrbit(() => view, paint)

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
		if (!view) return
		view.setMode(mode.value)
		view.setProjection(projection.value)
		view.draw()
		gizmo.value?.orient(view.camera.yaw, view.camera.pitch)
	})
}

function ink() {
	if (!view || !canvas.value) return
	const [r, g, b] = getComputedStyle(canvas.value)
		.color.match(/[\d.]+/g)!
		.map(Number)
	view.setInk([r! / 255, g! / 255, b! / 255])
	paint()
}

function show(model: Model) {
	if (!model.lines.length) {
		problem.value = "表示できる形状がありません"
		return
	}
	try {
		view = viewer(canvas.value!, model)
		orbit.remember()
		ready.value = true
		ink()
	} catch (error) {
		problem.value = (error as Error).message
	}
}

function finish() {
	coloring.value = null
	worker.terminate()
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
			finish()
			break
		case "end":
			finish()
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
const themes = new MutationObserver(ink)
onMounted(() => themes.observe(document.documentElement, { attributeFilter: ["class"] }))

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
			@pointerdown="orbit.down"
			@pointermove="orbit.move"
			@pointerup="orbit.up"
			@pointercancel="orbit.up"
			@wheel.prevent="orbit.zoom"
			@dblclick="orbit.reset"
			@keydown="orbit.key"
		/>
		<div v-if="ready" class="tools">
			<UFieldGroup size="xs" role="group" aria-label="投影">
				<UButton
					v-for="[value, text] in PROJECTIONS"
					:key="value"
					color="neutral"
					variant="outline"
					active-variant="soft"
					:active="projection === value"
					:aria-pressed="projection === value"
					@click="projection = value"
					>{{ text }}</UButton
				>
			</UFieldGroup>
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
		<ViewGizmo v-if="ready" ref="gizmo" @look="orbit.look" />
		<span v-if="ready && coloring" class="loading" role="status">{{ coloring }}</span>
		<div v-if="!ready" class="state" :role="problem ? 'alert' : 'status'">
			<UProgress v-if="!problem" :model-value="progress" size="xs" :aria-label="label" />
			<span>{{ label }}</span>
		</div>
	</div>
</template>

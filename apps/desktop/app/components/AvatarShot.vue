<script setup lang="ts">
import type { Portrait, ProjectAvatar } from "~~/shared/types"
import { totalStats } from "~/utils/stats"

const props = defineProps<{ projectId: string; avatar: ProjectAvatar }>()
const emit = defineEmits<{ done: [portrait: Portrait | null] }>()
usePortraitDrawing()
const stage = useModelStage()
const { problem, label, figure, done } = useModelLoader(stage)(
	{ base: `/api/projects/${props.projectId}`, path: props.avatar.key, pack: null, prefab: true },
	{ leads: true },
)
const canvas = useTemplateRef("canvas")
let left = false
function draw(): Portrait | null {
	const shown = figure.value
	const image = shown && !problem.value ? stage.picture() : null
	if (!image) return null
	const { stats } = shown!
	const load = stats ? totalStats([{ id: "", stats, shown: stage.motion.frames.get(shown!)?.shown }]) : null
	return { image, face: stage.face(), load }
}
onMounted(async () => {
	stage.mount(canvas.value!)
	await done
	if (!left) emit("done", draw())
})
onBeforeUnmount(() => {
	left = true
})
</script>

<template>
	<span class="shot" role="status">
		<canvas ref="canvas" aria-hidden="true" />
		<UIcon v-if="!figure" name="i-lucide-loader-circle" class="animate-spin" role="img" :aria-label="label" />
	</span>
</template>

<style scoped>
.shot {
	position: relative;
	display: grid;
	place-items: center;
	color: var(--muted);
	font-size: 24px;
	canvas {
		position: absolute;
		inset: 0;
		width: 100%;
		height: 100%;
	}
}
</style>

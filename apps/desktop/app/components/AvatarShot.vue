<script setup lang="ts">
import type { ProjectAvatar } from "~~/shared/types"

const props = defineProps<{ projectId: string; avatar: ProjectAvatar }>()
const emit = defineEmits<{ done: [image: string | null] }>()
const stage = useModelStage()
const { progress, problem, label, figure, done } = useModelLoader(stage)(
	{ base: `/api/projects/${props.projectId}`, path: props.avatar.key, pack: null, prefab: true },
	{
		leads: true,
		placed: () => {
			stage.motion.motion.value = "stand"
		},
	},
)
const canvas = useTemplateRef("canvas")
let left = false
onMounted(async () => {
	stage.mount(canvas.value!)
	await done
	await stage.motion.settled()
	if (!left) emit("done", figure.value && !problem.value ? stage.picture() : null)
})
onBeforeUnmount(() => {
	left = true
})
</script>

<template>
	<span class="shot" role="status">
		<canvas ref="canvas" aria-hidden="true" />
		<UProgress v-if="!figure" :model-value="progress" size="xs" :aria-label="label" />
	</span>
</template>

<style scoped>
.shot {
	position: relative;
	display: grid;
	place-items: center;
	canvas {
		position: absolute;
		inset: 0;
		width: 100%;
		height: 100%;
	}
}
</style>

<script setup lang="ts">
import type { Portrait, ProjectAvatar } from "~~/shared/types"

const props = defineProps<{ projectId: string; avatar: ProjectAvatar }>()
const emit = defineEmits<{ done: [portrait: Portrait | null] }>()
usePortraitDrawing()
const shot = useProjectShot(props.projectId, props.avatar)
const { label, shown } = shot
const canvas = useTemplateRef("canvas")
let left = false
onMounted(async () => {
	shot.mount(canvas.value!)
	await shot.done
	if (!left) emit("done", shot.draw())
})
onBeforeUnmount(() => {
	left = true
})
</script>

<template>
	<span class="shot" role="status">
		<canvas ref="canvas" aria-hidden="true" />
		<UIcon v-if="!shown" name="i-lucide-loader-circle" class="animate-spin" role="img" :aria-label="label" />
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

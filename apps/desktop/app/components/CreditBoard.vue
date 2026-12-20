<script setup lang="ts">
const props = defineProps<{ title: string; rows: CreditRow[] }>()
const canvas = useTemplateRef<HTMLCanvasElement>("canvas")
const colors = useBoardColors()

let frame = 0
function draw() {
	frame = 0
	if (canvas.value)
		drawCredits(canvas.value, props.title, props.rows, getComputedStyle(canvas.value).fontFamily, colors.value)
}
watch([canvas, () => props.title, () => props.rows, colors], () => (frame ||= requestAnimationFrame(draw)), {
	immediate: true,
	flush: "post",
})
onBeforeUnmount(() => cancelAnimationFrame(frame))

defineExpose({
	png: () => {
		if (frame) {
			cancelAnimationFrame(frame)
			draw()
		}
		return canvas.value!.toDataURL("image/png").split(",")[1]!
	},
})
</script>

<template>
	<canvas ref="canvas" class="credit-board" aria-label="クレジットボードの見本" role="img" />
</template>

<style scoped>
.credit-board {
	width: 100%;
	height: auto;
	max-height: 360px;
	object-fit: contain;
	border-radius: 6px;
}
</style>

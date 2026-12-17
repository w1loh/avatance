<script setup lang="ts">
import { chain, turn } from "~/utils/matrix"
import { RIGHT_ANGLE } from "~/utils/viewer"

const emit = defineEmits<{ look: [yaw: number, pitch: number] }>()
const angle = shallowRef({ yaw: 0, pitch: 0 })
defineExpose({
	orient(yaw: number, pitch: number) {
		if (angle.value.yaw !== yaw || angle.value.pitch !== pitch) angle.value = { yaw, pitch }
	},
})
const AXES = [
	{ axis: 0, sign: 1, label: "X", name: "左側面", yaw: -RIGHT_ANGLE, pitch: 0 },
	{ axis: 0, sign: -1, label: "", name: "右側面", yaw: RIGHT_ANGLE, pitch: 0 },
	{ axis: 1, sign: 1, label: "Y", name: "上面", yaw: 0, pitch: RIGHT_ANGLE },
	{ axis: 1, sign: -1, label: "", name: "下面", yaw: 0, pitch: -RIGHT_ANGLE },
	{ axis: 2, sign: 1, label: "Z", name: "正面", yaw: 0, pitch: 0 },
	{ axis: 2, sign: -1, label: "", name: "背面", yaw: Math.PI, pitch: 0 },
] as const
const RADIUS = 30

const points = computed(() => {
	const r = chain(turn(angle.value.pitch, 1, 2), turn(angle.value.yaw, 2, 0))
	return AXES.map((a) => ({
		...a,
		x: r[a.axis * 4]! * a.sign * RADIUS,
		y: -r[a.axis * 4 + 1]! * a.sign * RADIUS,
		z: r[a.axis * 4 + 2]! * a.sign,
	})).toSorted((a, b) => a.z - b.z)
})
</script>

<template>
	<div class="gizmo" role="group" aria-label="視点">
		<svg viewBox="-40 -40 80 80" aria-hidden="true">
			<line v-for="p in points.filter((p) => p.sign > 0)" :key="p.name" x1="0" y1="0" :x2="p.x" :y2="p.y" />
		</svg>
		<button
			v-for="p in points"
			:key="p.name"
			type="button"
			:class="{ positive: p.sign > 0 }"
			:style="{ translate: `${p.x}px ${p.y}px`, opacity: 0.55 + 0.45 * (p.z + 1) * 0.5 }"
			:aria-label="p.name"
			:title="p.name"
			@click="emit('look', p.yaw, p.pitch)"
		>
			{{ p.label }}
		</button>
	</div>
</template>

<script setup lang="ts">
defineProps<{ shown: string | null; playing: boolean }>()
const emit = defineEmits<{ play: [id: string] }>()
const { listed, arrangeMotions } = useMotions()
const { ids, dragged, start, hold, over, drop, end, press } = useReorder(
	() => listed.value.map(({ id }) => id),
	arrangeMotions,
)
const rows = computed(() => {
	const known = new Map(listed.value.map((motion) => [motion.id, motion]))
	return ids.value.flatMap((id) => known.get(id) ?? [])
})
</script>

<template>
	<ul class="motion-list" @dragover="hold" @drop="drop">
		<MotionRow
			v-for="(m, i) in rows"
			:key="m.id"
			:class="{ dragged: m.id === dragged }"
			:motion="m"
			:place="i + 1"
			:total="rows.length"
			:shown="m.id === shown"
			:playing="playing && m.id === shown"
			@play="emit('play', m.id)"
			@grab="start($event, m.id)"
			@over="over(m.id)"
			@release="end"
			@press="press($event, m.id)"
		/>
	</ul>
</template>

<style scoped>
.motion-list {
	min-width: 0;
}
</style>

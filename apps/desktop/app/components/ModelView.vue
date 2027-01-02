<script setup lang="ts">
import type { ModelRequest } from "~/workers/model"

const props = defineProps<{ request: ModelRequest; name: string }>()
const stage = useModelStage()
const { progress, problem, coloring, label, figure } = useModelLoader(stage)(props.request, { leads: true })
const sources = computed(() => {
	const shown = figure.value
	return shown?.stats ? [{ id: props.name, stats: shown.stats, shown: stage.motion.frames.get(shown)?.shown }] : []
})
</script>

<template>
	<ModelStage :stage="stage" :name="name" :label="label" :problem="problem" :progress="progress" :notice="coloring" />
	<slot :stage="stage" :settled="!!figure && !coloring" />
	<ModelStatsTable v-if="sources.length" :sources="sources" :model-only="!request.prefab" />
</template>

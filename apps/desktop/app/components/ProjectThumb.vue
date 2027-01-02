<script setup lang="ts">
import type { ProjectSummary } from "~~/shared/types"

const props = defineProps<{ project: Pick<ProjectSummary, "thumbnail" | "kind"> }>()
const lost = ref<string | null>(null)
const src = computed(() => (props.project.thumbnail === lost.value ? null : thumbUrl(props.project.thumbnail)))
</script>

<template>
	<span class="thumb"
		><img v-if="src" :src="src" alt="" loading="lazy" draggable="false" @error="lost = project.thumbnail" /><UIcon
			v-else
			:name="projectIcon(project.kind)"
	/></span>
</template>

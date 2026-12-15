<script setup lang="ts">
import type { ProjectKind } from "~~/shared/types"

const props = defineProps<{ kind: ProjectKind }>()
const shown = computed(() => projectKind(props.kind))
</script>

<template>
	<UIcon :name="shown.icon" class="project-icon" role="img" :aria-label="shown.label" :title="shown.label" />
</template>

<style scoped>
.project-icon {
	flex: none;
	margin-right: 4px;
	vertical-align: -2px;
	color: var(--muted);
}
</style>

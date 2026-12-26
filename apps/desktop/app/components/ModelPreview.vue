<script setup lang="ts">
import { PREFAB } from "~~/shared/types"
import type { FileNode } from "~/composables/useFileTree"

const props = defineProps<{ node: FileNode }>()
const stage = useModelStage()
const { progress, problem, coloring, label } = useModelLoader(stage)(
	{
		base: `/api/files/${props.node.file.hash}`,
		path: props.node.path,
		pack: props.node.pack,
		prefab: PREFAB.test(props.node.name),
	},
	{ leads: true },
)
</script>

<template>
	<ModelStage
		:stage="stage"
		:name="node.name"
		:label="label"
		:problem="problem"
		:progress="progress"
		:notice="coloring"
	/>
</template>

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
	<ModelStage :stage="stage" :name="node.name">
		<span v-if="coloring" class="loading" role="status">{{ coloring }}</span>
		<template #state>
			<div class="state" :role="problem ? 'alert' : 'status'">
				<UProgress v-if="!problem" :model-value="progress" size="xs" :aria-label="label" />
				<span>{{ label }}</span>
			</div>
		</template>
	</ModelStage>
</template>

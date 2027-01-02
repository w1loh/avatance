<script setup lang="ts">
import type { WorldRequest } from "~/workers/world"

const props = defineProps<{ request: WorldRequest; name: string }>()
const stage = useWorldStage(props.request)
const { roofless, missing, ready } = stage
const { progress, problem, coloring, label } = stage.loading
</script>

<template>
	<ModelStage :stage="stage" :name="name" :label="label" :problem="problem" :progress="progress" :notice="coloring">
		<template #tools>
			<ToggleButton v-model="roofless" icon="i-lucide-scissors">天井を切る</ToggleButton>
		</template>
	</ModelStage>
	<p v-if="missing" class="problem" role="status">{{ missing }}個の部品を読み取れないため、表示していません。</p>
	<slot :snapshot="stage.snapshot" :settled="ready && !coloring" />
</template>

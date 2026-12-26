<script setup lang="ts">
const stage = useModelStage()
const fitting = useFitting(stage)
const { room, leadId, loadings } = fitting
const lead = computed(() => loadings.get(leadId.value ?? ""))
const problem = computed(
	() =>
		fitting.problem.value ||
		(room.value && !room.value.avatar
			? "このアバターの商品に prefab と FBX を含む unitypackage がありません。"
			: lead.value?.problem.value),
)
</script>

<template>
	<div class="room">
		<FittingRack :fitting="fitting" />
		<ModelStage
			:stage="stage"
			name="試着"
			:label="lead?.label.value ?? '読み込んでいます'"
			:problem="problem"
			:progress="lead?.progress.value"
		/>
		<FittingLayers :fitting="fitting" />
	</div>
</template>

<script setup lang="ts">
const { target, finish } = useIdlePortraits()
</script>

<template>
	<div v-if="target" class="idle" aria-hidden="true" inert>
		<ProjectShot
			:key="`${target.projectId} ${target.avatar.key}`"
			:project-id="target.projectId"
			:avatar="target.avatar"
			@done="finish"
		/>
	</div>
</template>

<style scoped>
.idle {
	position: fixed;
	width: 1px;
	height: 1px;
	overflow: hidden;
	opacity: 0;
	pointer-events: none;
}
</style>

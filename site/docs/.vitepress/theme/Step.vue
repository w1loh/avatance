<script setup lang="ts">
import AppShot from "./AppShot.vue"
import sizes from "./shots.json"

defineProps<{ image: keyof typeof sizes; alt: string }>()
</script>

<template>
	<div class="step" :class="{ wide: sizes[image][0] > 700 }">
		<div><slot /></div>
		<AppShot :name="image" :alt="alt" />
	</div>
</template>

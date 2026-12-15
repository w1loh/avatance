<script setup lang="ts">
import { withBase } from "vitepress"
import sizes from "./shots.json"

const { name, eager } = defineProps<{ name: keyof typeof sizes; alt: string; eager?: boolean }>()
</script>

<template>
	<figure class="shot">
		<img
			v-for="mode in ['light', 'dark']"
			:key="mode"
			:class="mode"
			:src="withBase(`/shots/${name}-${mode}.webp`)"
			:alt="alt"
			:width="sizes[name][0]"
			:height="sizes[name][1]"
			:loading="eager && mode === 'light' ? 'eager' : 'lazy'"
			:fetchpriority="eager && mode === 'light' ? 'high' : undefined"
			decoding="async"
		/>
	</figure>
</template>

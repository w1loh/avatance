<script setup lang="ts">
import { withBase } from "vitepress"

const { path } = defineProps<{ path: string }>()
</script>

<template>
	<a :href="withBase(path)" download>{{ path.split("/").at(-1) }}</a>
</template>

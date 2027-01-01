<script setup lang="ts">
import { secured, splitLinks } from "~/utils/links"

const props = defineProps<{ text: string }>()
const parts = computed(() => splitLinks(props.text))
</script>

<template>
	<template v-for="({ text: part, isLink }, i) in parts" :key="i"
		><PageLink v-if="isLink" :url="secured(part)">{{ part }}</PageLink
		><template v-else>{{ part }}</template></template
	>
</template>

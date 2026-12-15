<script setup lang="ts">
const { marquee } = defineProps<{ marquee: ReturnType<typeof useMarquee> }>()
</script>

<template><div v-show="marquee.box.value" class="marquee" :style="marquee.box.value ?? {}" /></template>

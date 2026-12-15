<script setup lang="ts">
const CODES = { minimize: 0xe921, maximize: 0xe922, restore: 0xe923, close: 0xe8bb }
defineProps<{ name: keyof typeof CODES }>()
</script>

<template><span class="glyph" aria-hidden="true">{{ String.fromCharCode(CODES[name]) }}</span></template>

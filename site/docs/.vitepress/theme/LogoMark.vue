<script setup lang="ts">
import { withBase } from "vitepress"

const style = { maskImage: `url(${withBase("/logo.svg")})` }
</script>

<template>
	<i :style="style" />
</template>

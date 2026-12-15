<script setup lang="ts">
import { useData } from "vitepress"
import DefaultTheme from "vitepress/theme-without-fonts"
import LogoMark from "./LogoMark.vue"
import SectionNav from "./SectionNav.vue"
import SiteFooter from "./SiteFooter.vue"

const { page } = useData()
const { Layout } = DefaultTheme
</script>

<template>
	<Layout>
		<template #nav-bar-title-before><LogoMark class="nav-logo" /></template>
		<template #nav-bar-content-before><SectionNav v-if="page.relativePath === 'index.md'" /></template>
		<template #layout-bottom><SiteFooter /></template>
	</Layout>
</template>

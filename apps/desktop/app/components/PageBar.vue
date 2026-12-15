<script setup lang="ts">
const { name = "top" } = defineProps<{ name?: "top" | "bar" }>()
const bar = ref<HTMLElement>()
let page: HTMLElement
let observer: ResizeObserver

onMounted(() => {
	page = bar.value!.closest<HTMLElement>(".page")!
	const measure = () => page.style.setProperty(`--page-${name}`, `${bar.value!.offsetHeight}px`)
	measure()
	observer = new ResizeObserver(measure)
	observer.observe(bar.value!)
})
onBeforeUnmount(() => {
	observer.disconnect()
	page.style.removeProperty(`--page-${name}`)
})
</script>

<template>
	<div ref="bar" class="page-bar" :class="name"><slot /></div>
</template>

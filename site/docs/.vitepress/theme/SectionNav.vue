<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref } from "vue"
import { SECTION_IDS, SECTION_LABELS } from "./sections"

const nav = ref<HTMLElement>()
const list = ref<HTMLElement>()
const current = ref(0)
let frame = 0

function measure() {
	frame = 0
	const tops = SECTION_IDS.map((id) => document.getElementById(id)?.getBoundingClientRect().top ?? 0)
	const last = SECTION_IDS.length - 1
	let at = tops.findLastIndex((top) => top <= 1)
	if (at < 0) at = 0
	const part = at === last ? 0 : Math.min(Math.max(-tops[at]! / (tops[at + 1]! - tops[at]!), 0), 1)
	const bottom = document.documentElement.scrollHeight - innerHeight
	const total = bottom > 0 ? Math.min(Math.max(scrollY / bottom, 0), 1) : 0
	const end = total > 0.998
	current.value = end ? last : part > 0.5 ? at + 1 : at
	const links = [...list.value!.querySelectorAll("a")]
	const right = (i: number) => links[i]!.offsetLeft + links[i]!.offsetWidth
	const reach = end ? right(last) : right(at) + (at === last ? 0 : (right(at + 1) - right(at)) * part)
	nav.value!.style.setProperty("--total", String(total))
	nav.value!.style.setProperty("--reach", `${reach}px`)
}
const schedule = () => {
	frame ||= requestAnimationFrame(measure)
}

onMounted(() => {
	addEventListener("scroll", schedule, { passive: true })
	addEventListener("resize", schedule)
	schedule()
})
onBeforeUnmount(() => {
	cancelAnimationFrame(frame)
	removeEventListener("scroll", schedule)
	removeEventListener("resize", schedule)
})
</script>

<template>
	<nav ref="nav" class="section-nav" aria-label="ページ内の移動">
		<div ref="list">
			<a
				v-for="(id, i) in SECTION_IDS"
				:key="id"
				:href="`#${id}`"
				:aria-current="i === current ? 'location' : undefined"
				:class="{ passed: i < current }"
				>{{ SECTION_LABELS[id] }}</a
			>
			<i />
		</div>
		<i class="page-progress" />
	</nav>
</template>

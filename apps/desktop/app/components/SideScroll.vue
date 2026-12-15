<script setup lang="ts">
const body = ref<HTMLElement>()
const before = ref(false)
const after = ref(false)
let goal: number | null = null
let observer: ResizeObserver

function measure() {
	const { scrollLeft, scrollWidth, clientWidth } = body.value!
	before.value = scrollLeft > 1
	after.value = scrollLeft + clientWidth < scrollWidth - 1
}
function wheel(event: WheelEvent) {
	const el = body.value!
	const end = el.scrollWidth - el.clientWidth
	if (end < 1 || event.ctrlKey) return
	event.preventDefault()
	const delta = Math.abs(event.deltaX) > Math.abs(event.deltaY) ? event.deltaX : event.deltaY
	goal = Math.max(0, Math.min(end, (goal ?? el.scrollLeft) + delta * (event.deltaMode ? 32 : 1)))
	el.scrollTo({ left: goal, behavior: "smooth" })
}
function reveal(target: Element | null | undefined) {
	target?.scrollIntoView({ inline: "nearest", block: "nearest" })
}
onMounted(() => {
	observer = new ResizeObserver(measure)
	observer.observe(body.value!)
	observer.observe(body.value!.firstElementChild!)
	reveal(body.value!.querySelector("[role=tab][data-state=active]"))
})
onBeforeUnmount(() => observer.disconnect())
</script>

<template>
	<div class="side-scroll">
		<div
			ref="body"
			class="side-scroll-body"
			:class="{ before, after }"
			@wheel="wheel"
			@scroll.passive="measure"
			@scrollend="goal = null"
			@click="reveal(($event.target as Element).closest('[role=tab]'))"
		>
			<div><slot /></div>
		</div>
		<slot name="end" />
	</div>
</template>

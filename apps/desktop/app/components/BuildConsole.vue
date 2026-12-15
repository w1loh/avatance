<script setup lang="ts">
import type { BuildProgress } from "~~/shared/types"

const props = defineProps<{ source: string; title: string }>()
const FAST = 150
const SLOW = 1000
const shown = ref(false)
const label = ref("")
const percent = ref(0)
const lines = shallowRef<{ key: number; text: string }[]>([])
const output = useTemplateRef("output")
let seq = 0
let key = 0
let seen = false
let pause = FAST
let timer: ReturnType<typeof setTimeout> | undefined

watch(
	() => props.source,
	() => {
		seq = 0
		seen = false
		percent.value = 0
		label.value = ""
		schedule(FAST)
	},
)

function schedule(delay: number) {
	clearTimeout(timer)
	timer = setTimeout(poll, delay)
}

async function poll() {
	const { source } = props
	const next = await api<BuildProgress>("GET", `${source}?after=${seq}`).catch(() => null)
	if (source !== props.source) return
	if (next && !next.seq && seen) return
	if (next?.seq && next.seq !== seq) {
		seen = true
		seq = next.seq
		label.value = next.label
		percent.value = next.percent
		pause = FAST
		if (next.lines.length) {
			const box = output.value
			const follow = !box || box.scrollTop + box.clientHeight >= box.scrollHeight - 24
			lines.value = [...lines.value, ...next.lines.map((text) => ({ key: key++, text }))].slice(-300)
			await nextTick()
			if (follow) output.value?.scrollTo(0, output.value.scrollHeight)
		}
	} else pause = Math.min(pause * 2, SLOW)
	schedule(pause)
}
const delay = setTimeout(() => {
	shown.value = true
	nextTick(() => output.value?.scrollTo(0, output.value.scrollHeight))
}, 300)
onMounted(() => schedule(0))
onBeforeUnmount(() => {
	clearTimeout(timer)
	clearTimeout(delay)
})
</script>

<template>
	<div class="console" :class="{ waiting: !shown }">
		<div class="row">
			<strong>{{ title }}</strong><small>{{ label }}</small><span class="spacer" /><span>{{ percent }}%</span>
		</div>
		<UProgress :model-value="percent" size="xs" :aria-label="title" />
		<pre
			ref="output"
			tabindex="0"
			aria-label="処理の内容"
		><div v-for="line in lines" :key="line.key" :class="{ head: /^[>#]/.test(line.text) }">{{ line.text }}</div></pre>
	</div>
</template>

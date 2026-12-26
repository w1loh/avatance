<script setup lang="ts">
const props = defineProps<{ code: string }>()
const COLORS = {
	light: {
		bg: "#fcfcfb",
		fg: "#1d1d1b",
		muted: "#666663",
		line: "#7d7d79",
		surface: "#f0f0ef",
		"surface-alt": "#e6e6e4",
	},
	dark: {
		bg: "#212121",
		fg: "#e4e4e2",
		muted: "#a0a09d",
		line: "#8d8d8a",
		surface: "#2c2c2c",
		"surface-alt": "#343434",
	},
}
const { theme } = useTheme()
const figure = shallowRef<{ svg: string; width: number } | null>(null)
const failed = ref(false)
const src = computed(() => {
	if (!figure.value) return ""
	const { line, fg, ...rest } = COLORS[theme.value]
	const style = Object.entries({ ...rest, fg, line, border: line, accent: fg, radius: "2px" })
		.map(([name, value]) => `--pele-${name}:${value};`)
		.join("")
	return `data:image/svg+xml,${encodeURIComponent(figure.value.svg.replace('style="', `style="${style}`))}`
})

onMounted(async () => {
	try {
		const { renderAsync } = await import("pele/lazy")
		figure.value = await renderAsync(props.code, {
			fontFamily: "'Yu Gothic UI', Meiryo, sans-serif",
			links: false,
			images: false,
			limit: 20_000,
			config: { flowchart: { wrappingWidth: 320 }, sequence: { mirrorActors: false } },
		})
	} catch {
		failed.value = true
	}
})
</script>

<template>
	<img v-if="figure" class="diagram" :src="src" :width="figure.width" :alt="code" />
	<template v-else-if="failed">
		<p class="note">図として表示できないため、元の記述を表示しています。</p>
		<pre><code>{{ code }}</code></pre>
	</template>
</template>

<script setup lang="ts">
import type { Token } from "marked"
import { MermaidFigure } from "#components"
import { markdownNodes, parseMarkdown } from "~/utils/markdown"

const props = defineProps<{ text: string; path: string; hash: string }>()
const { attempt } = useNotice()
const tokens = computed<Token[] | null>(() => {
	try {
		return parseMarkdown(props.text, /\.md$/i.test(props.path))
	} catch {
		return null
	}
})
const Content = () =>
	markdownNodes(tokens.value!, {
		diagram: (code) => h(MermaidFigure, { code }),
		image: (href) => {
			const path = siblingPath(props.path, href)
			return path && isViewable(path) ? viewUrl(props.hash, path) : null
		},
		open: (url) => {
			attempt(() => api("POST", "/pages/open", { url }))
		},
	})
</script>

<template>
	<article v-if="tokens" class="document"><Content /></article>
	<pre v-else>{{ text }}</pre>
</template>

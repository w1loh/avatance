<script setup lang="ts">
import { MermaidFigure } from "#components"
import { markdownNodes } from "~/utils/markdown"

const props = defineProps<{ text: string; path: string; hash: string }>()
const { attempt } = useNotice()
const { tokens, failed } = useMarkdown({ source: props.text, indented: isMarkdownFile(props.path) })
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
	<template v-else-if="failed">
		<p class="note">整形できないため、原文を表示しています。</p>
		<pre>{{ text }}</pre>
	</template>
	<div v-else class="document" aria-busy="true"></div>
</template>

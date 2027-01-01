<script setup lang="ts">
import { MermaidFigure } from "#components"
import { markdownNodes } from "~/utils/markdown"

const props = defineProps<{ text: string; indented?: boolean; image?: (href: string) => string | null }>()
const { attempt } = useNotice()
const { tokens, failed } = useMarkdown({ source: props.text, indented: props.indented ?? false })
const Content = () =>
	markdownNodes(tokens.value!, {
		diagram: (code) => h(MermaidFigure, { code }),
		image: (href) => props.image?.(href) ?? null,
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

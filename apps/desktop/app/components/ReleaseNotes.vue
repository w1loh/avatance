<script setup lang="ts">
const props = defineProps<{ text: string }>()
type Block = { kind: "heading" | "paragraph"; text: string } | { kind: "list"; items: string[] }
const plain = (line: string) => line.replace(/\*\*|__|`/g, "").trim()
const join = (head: string, tail: string) =>
	head + (/[\x21-\x7e]$/.test(head) && /^[\x21-\x7e]/.test(tail) ? " " : "") + tail
const blocks = computed(() => {
	const result: Block[] = []
	for (const line of props.text.split("\n")) {
		const last = result.at(-1)
		const item = /^\s*[-*]\s+(.*)$/.exec(line)
		const heading = /^#{1,6}\s+(.*)$/.exec(line)
		if (!line.trim()) result.push({ kind: "paragraph", text: "" })
		else if (heading) result.push({ kind: "heading", text: plain(heading[1]!) })
		else if (item && last?.kind === "list") last.items.push(plain(item[1]!))
		else if (/^\s/.test(line) && last?.kind === "list") last.items.push(join(last.items.pop()!, plain(line)))
		else if (item) result.push({ kind: "list", items: [plain(item[1]!)] })
		else if (last?.kind === "paragraph" && last.text) last.text = join(last.text, plain(line))
		else result.push({ kind: "paragraph", text: plain(line) })
	}
	return result.filter((block) => block.kind === "list" || block.text)
})
</script>

<template>
	<div class="release-notes">
		<template v-for="(block, i) in blocks" :key="i">
			<h4 v-if="block.kind === 'heading'">{{ block.text }}</h4>
			<ul v-else-if="block.kind === 'list'">
				<li v-for="(item, j) in block.items" :key="j">{{ item }}</li>
			</ul>
			<p v-else>{{ block.text }}</p>
		</template>
	</div>
</template>

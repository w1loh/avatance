<script setup lang="ts">
import { CLIP, CONTROLLER, MODEL, PREFAB } from "~~/shared/types"
import type { FileNode } from "~/composables/useFileTree"

const props = defineProps<{ node: FileNode }>()
const wide = defineModel<boolean>("wide", { default: false })
const { toast } = useNotice()
const text = ref<string | null>(null)
const broken = ref(false)
const raw = ref(false)
const markdown = computed(() => text.value !== null && looksMarkdown(props.node.name, text.value))

const info = computed(() =>
	props.node.source === undefined
		? undefined
		: props.node.file.inspection.unityPackages.find((p) => p.path === props.node.source),
)
const unused = computed(
	() => !!info.value && !!props.node.file.entries && !props.node.file.entries.includes(info.value.path),
)
const summary = computed(() =>
	[
		props.node.size === null ? "" : formatSize(props.node.size),
		props.node.nested ? `${props.node.nested.length}項目` : "",
		info.value ? `素材 ${info.value.assets}件` : "",
		info.value?.hasScripts ? "プログラムを含む" : "",
	]
		.filter(Boolean)
		.join("、"),
)
const image = computed(() => {
	const { node } = props
	return node.pack === null && !node.nested && isViewable(node.name) ? viewUrl(node.file.hash, node.path) : ""
})
function siblingImage(href: string) {
	const path = siblingPath(props.node.path, href)
	return path && isViewable(path) ? viewUrl(props.node.file.hash, path) : null
}
const model = computed(
	() =>
		!props.node.nested &&
		(MODEL.test(props.node.name) || (props.node.pack !== null && PREFAB.test(props.node.name))),
)
const motion = computed(
	() =>
		!props.node.nested &&
		(CLIP.test(props.node.name) || (props.node.pack !== null && CONTROLLER.test(props.node.name))),
)
const previewable = computed(
	() => (!!image.value && !broken.value) || text.value !== null || model.value || motion.value,
)
const isDoc = computed(() => props.node.pack === null && props.node.file.inspection.docs.includes(props.node.path))

onMounted(async () => {
	if (!isDoc.value || /\.pdf$/i.test(props.node.path)) return
	try {
		const { node } = props
		text.value = (await api("GET", `/files/${node.file.hash}/doc?path=${encodeURIComponent(node.path)}`)).text
	} catch (error) {
		toast((error as Error).message, true)
	}
})
</script>

<template>
	<div class="preview" aria-label="プレビュー">
		<div class="preview-head">
			<strong class="file-name">{{ node.name }}</strong>
			<UButton
				v-if="markdown"
				size="xs"
				variant="ghost"
				icon="i-lucide-code-xml"
				:aria-pressed="raw"
				@click="raw = !raw"
				>{{ raw ? "整形して表示" : "原文を表示" }}</UButton
			>
			<UButton
				v-if="previewable || wide"
				size="xs"
				variant="ghost"
				:icon="wide ? 'i-lucide-minimize-2' : 'i-lucide-maximize-2'"
				:aria-pressed="wide"
				@click="wide = !wide"
				>{{ wide ? "元のサイズ" : "最大化" }}</UButton
			>
			<slot name="actions" />
		</div>
		<p class="note">{{ summary }}</p>
		<p v-if="unused" class="note">このリリースでは使用していません。</p>
		<p v-if="node.file.inspection.error && isRootNode(node)" class="problem">
			{{ node.file.inspection.error }}
		</p>
		<img v-if="image && !broken" :src="image" :alt="node.name" @error="broken = true" />
		<LazyMarkdownView
			v-else-if="markdown && !raw"
			:text="text!"
			:indented="isMarkdownFile(node.path)"
			:image="siblingImage"
		/>
		<pre v-else-if="text !== null">{{ text }}</pre>
		<ModelPreview v-else-if="model" :node="node" />
		<MotionPreview v-else-if="motion" :node="node" />
		<div v-else class="blank">
			<UIcon :name="node.icon" /><span v-if="!isExpandable(node)">プレビュー非対応</span>
		</div>
	</div>
</template>

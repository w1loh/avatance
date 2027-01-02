<script setup lang="ts">
import type { ProjectSummary } from "~~/shared/types"

const props = defineProps<{ project: ProjectSummary }>()
const { attempt } = useNotice()
const { setCover } = useProjectActions()
const input = useTemplateRef("input")
const items = computed(() => [
	{
		label: "画像を選択",
		icon: "i-lucide-image-up",
		onSelect: () => (input.value!.$el as HTMLInputElement).click(),
	},
	{
		label: props.project.kind === "world" ? "ワールドの画像に戻す" : "先頭のアバターの顔に戻す",
		icon: "i-lucide-rotate-ccw",
		disabled: !props.project.covered,
		onSelect: () => setCover(props.project.id, null),
	},
])
const choose = (file: File) =>
	attempt(async () => {
		await setCover(props.project.id, await toThumbnail(file))
	})
</script>

<template>
	<UDropdownMenu :items="items">
		<button type="button" class="cover" aria-label="サムネイルを変更" title="サムネイルを変更">
			<ProjectThumb :project="project" /><UIcon name="i-lucide-image-up" />
		</button>
	</UDropdownMenu>
	<ImageInput ref="input" class="sr-only" tabindex="-1" @choose="choose" />
</template>

<style scoped>
.cover {
	position: relative;
	flex: none;
	align-self: start;
	width: 112px;
	border: 1px solid var(--line);
	border-radius: 2px;
	> .iconify {
		position: absolute;
		right: 4px;
		bottom: 4px;
		padding: 4px;
		box-sizing: content-box;
		background: var(--bg);
		border-radius: 2px;
		opacity: 0;
	}
	&:is(:hover, :focus-visible, [data-state="open"]) {
		border-color: var(--control);
		> .iconify {
			opacity: 1;
		}
	}
}
</style>

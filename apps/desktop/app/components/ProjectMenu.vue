<script setup lang="ts">
import type { ContextMenuItem } from "@nuxt/ui"
import type { ProjectSummary } from "~~/shared/types"

const props = defineProps<{ projects: ProjectSummary[] }>()
const emit = defineEmits<{ remove: [project: ProjectSummary] }>()
const { projectId } = useNav()
const { attempt, toast } = useNotice()
const { openUnity, setFavorite, creditItem } = useProjectActions()
const copy = useCopy()
const crediting = ref<string | null>(null)

function items(id: string): ContextMenuItem[][] {
	const project = props.projects.find((p) => p.id === id)
	if (!project) return []
	return [
		[
			{ label: "開く", icon: "i-lucide-arrow-right", onSelect: () => (projectId.value = id) },
			{
				label: "Unity で開く",
				icon: "i-lucide-cuboid",
				disabled: project.running,
				onSelect: () => openUnity(id),
			},
			{
				label: "照合",
				icon: "i-lucide-refresh-cw",
				disabled: project.busy,
				onSelect: () => attempt(() => api("POST", `/projects/${id}/scan`)),
			},
		],
		[
			{
				label: project.favorite ? "お気に入りから外す" : "お気に入りに追加",
				icon: "i-lucide-star",
				onSelect: () => setFavorite(id, !project.favorite),
			},
			creditItem(project, () => (crediting.value = id)),
			{
				label: "パスをコピー",
				icon: "i-lucide-copy",
				onSelect: async () => {
					if (await copy(project.path)) toast("コピーしました。")
				},
			},
		],
		project.manual
			? [{ label: "一覧から除外", icon: "i-lucide-x", color: "error", onSelect: () => emit("remove", project) }]
			: [],
	]
}
</script>

<template>
	<ListMenu v-slot="{ pick }" :items="items"><slot :pick="pick" /></ListMenu>
	<LazyCreditModal v-if="crediting" :project-id="crediting" @close="crediting = null" />
</template>

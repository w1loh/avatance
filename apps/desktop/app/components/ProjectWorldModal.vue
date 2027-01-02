<script setup lang="ts">
import type { WorldScene } from "~~/shared/types"

const props = defineProps<{ projectId: string; name: string }>()
const emit = defineEmits<{ close: []; chosen: [] }>()
const { tryRead, attempt } = useNotice()
const scenes = shallowRef<WorldScene[] | null>(null)
const scene = ref("")
const items = computed(() => scenes.value?.map((s) => ({ label: s.scene, value: s.scene })) ?? null)
const note = computed(
	() =>
		`最後に保存した ${scene.value} をスポーン地点の上から見た形です。焼き込んだ光、空、反射、独自のシェーダーは再現していません。`,
)

async function choose(next: string) {
	scene.value = next
	if ((await attempt(() => api("POST", `/projects/${props.projectId}/worlds`, { scene: next }))).ok) emit("chosen")
}

onMounted(async () => {
	const found = await tryRead(() => api<WorldScene[]>("GET", `/projects/${props.projectId}/worlds`))
	if (!found.ok) return emit("close")
	scenes.value = found.value
	scene.value = found.value.find((s) => s.chosen)?.scene ?? ""
})
</script>

<template>
	<SceneModal
		:model-value="scene"
		:title="`${name} のワールド`"
		kind="シーン"
		:width="960"
		:choices="items"
		@update:model-value="choose"
		@close="emit('close')"
	>
		<template #empty
			>保存済みのシーンにワールドの設定が見つかりませんでした。Unity で VRCWorld
			を配置し、保存してください。</template
		>
		<WorldView :key="scene" v-slot="{ snapshot, settled }" :request="worldRequest(projectId, scene)" :name="name">
			<CoverShoot :project-id="projectId" :snapshot="snapshot" :disabled="!settled" />
		</WorldView>
		<p class="note">{{ note }}</p>
	</SceneModal>
</template>

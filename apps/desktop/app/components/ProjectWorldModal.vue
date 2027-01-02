<script setup lang="ts">
import type { WorldScene } from "~~/shared/types"

const props = defineProps<{ projectId: string; name: string }>()
const emit = defineEmits<{ close: []; chosen: [] }>()
const { tryRead, attempt } = useNotice()
const scenes = shallowRef<WorldScene[] | null>(null)
const scene = ref("")
const items = computed(() => scenes.value?.map((s) => ({ label: s.scene, value: s.scene })) ?? [])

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
	<BaseModal :title="`${name} のワールド`" :width="960" @close="emit('close')">
		<p v-if="!scenes" class="empty" role="status">ワールドのシーンを探しています。</p>
		<p v-else-if="!scene" class="empty">
			保存済みのシーンにワールドの設定が見つかりませんでした。Unity で VRCWorld を配置し、保存してください。
		</p>
		<div v-else class="world">
			<FieldRow v-if="scenes.length > 1" label="シーン"
				><USelectMenu
					class="w-full"
					:model-value="scene"
					:items="items"
					value-key="value"
					:search-input="{ placeholder: 'シーンを検索' }"
					aria-label="シーン"
					@update:model-value="choose($event)"
			/></FieldRow>
			<WorldView
				:key="scene"
				v-slot="{ snapshot, settled }"
				:request="worldRequest(projectId, scene)"
				:name="name"
			>
				<CoverShoot :project-id="projectId" :snapshot="snapshot" :disabled="!settled" />
			</WorldView>
			<p class="note">
				最後に保存した
				{{ scene }}
				をスポーン地点の上から見た形です。焼き込んだ光、空、反射、独自のシェーダーは再現していません。
			</p>
		</div>
	</BaseModal>
</template>

<style scoped>
.world {
	display: grid;
	gap: 12px;
	:deep(.model) {
		height: 52vh;
		overflow: hidden;
		border: 1px solid var(--line);
		border-radius: 2px;
	}
}
</style>

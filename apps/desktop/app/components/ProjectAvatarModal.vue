<script setup lang="ts">
import type { ProjectAvatar } from "~~/shared/types"

const props = defineProps<{ projectId: string; name: string; chosen?: string }>()
const emit = defineEmits<{ close: [] }>()
const { tryRead } = useNotice()
const avatars = shallowRef<ProjectAvatar[] | null>(null)
const key = ref("")
const avatar = computed(() => avatars.value?.find((a) => a.key === key.value))
const items = computed(
	() =>
		avatars.value?.map((a) => ({
			label: a.active ? a.name : `${a.name}（非表示）`,
			value: a.key,
			description: a.scene,
		})) ?? [],
)
const request = computed(() => ({
	base: `/api/projects/${props.projectId}`,
	path: key.value,
	pack: null,
	prefab: true,
}))

onMounted(async () => {
	const found = await tryRead(() => api<ProjectAvatar[]>("GET", `/projects/${props.projectId}/avatars`))
	if (!found.ok) return emit("close")
	avatars.value = found.value
	key.value = (found.value.find((a) => a.key === props.chosen) ?? found.value[0])?.key ?? ""
})
</script>

<template>
	<BaseModal :title="`${name} のアバター`" :width="800" @close="emit('close')">
		<p v-if="!avatars" class="empty" role="status">シーンからアバターを探しています。</p>
		<p v-else-if="!avatar" class="empty">
			保存済みのシーンにアバターが見つかりませんでした。Unity でアバターをシーンに配置し、保存してください。
		</p>
		<div v-else class="avatar">
			<FieldRow v-if="avatars.length > 1" label="アバター"
				><USelectMenu
					v-model="key"
					class="w-full"
					:items="items"
					value-key="value"
					:filter-fields="['label', 'description']"
					:search-input="{ placeholder: 'アバターを検索' }"
					aria-label="アバター"
			/></FieldRow>
			<ModelView :key="key" v-slot="{ stage, settled }" :request="request" :name="avatar.name">
				<CoverShoot :project-id="projectId" :snapshot="stage.snapshot" :disabled="!settled" />
			</ModelView>
			<p class="note">
				最後に保存した {{ avatar.scene }} の内容です。Unity で変更した場合は、保存してから開き直してください。
			</p>
		</div>
	</BaseModal>
</template>

<style scoped>
.avatar {
	display: grid;
	gap: 12px;
}
.avatar :deep(.model) {
	height: 45vh;
	overflow: hidden;
	border: 1px solid var(--line);
	border-radius: 2px;
}
</style>

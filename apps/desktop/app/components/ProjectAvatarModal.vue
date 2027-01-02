<script setup lang="ts">
import type { ProjectAvatar } from "~~/shared/types"

const props = defineProps<{ projectId: string; name: string; chosen?: string }>()
const emit = defineEmits<{ close: [] }>()
const { tryRead, toast } = useNotice()
const { setCover } = useProjectActions()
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

async function shoot(image: string | null) {
	if (!image) return toast("アバターが画面に写っていません。", true)
	if ((await setCover(props.projectId, image)).ok) toast("サムネイルに設定しました。")
}

onMounted(async () => {
	const found = await tryRead(() => api<ProjectAvatar[]>("GET", `/projects/${props.projectId}/avatars`))
	if (!found.ok) return emit("close")
	avatars.value = found.value
	key.value = (found.value.find((a) => a.key === props.chosen) ?? found.value[0])?.key ?? ""
})
</script>

<template>
	<BaseModal :title="`${name} のアバター`" width="max-w-200" @close="emit('close')">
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
				<div class="shoot">
					<UButton icon="i-lucide-camera" :disabled="!settled" @click="shoot(stage.snapshot())"
						>この構図をサムネイルに設定</UButton
					>
					<HelpTip
						text="表示中の向きと大きさのまま、中央を正方形に切り取ってプロジェクトのサムネイルにします。"
					/>
				</div>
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
.shoot {
	display: flex;
	align-items: center;
	gap: 6px;
}
.avatar :deep(.model) {
	height: min(420px, 45vh);
	overflow: hidden;
	border: 1px solid var(--line);
	border-radius: 2px;
}
</style>

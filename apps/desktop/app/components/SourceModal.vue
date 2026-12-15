<script setup lang="ts">
import type { MigrationSource } from "~~/shared/types"

const props = defineProps<{ id: string; name: string }>()
const emit = defineEmits<{ close: [] }>()
const { attempt, tryRead } = useNotice()
const sources = ref<MigrationSource[] | null>(null)
const sourceId = ref("")
const busy = ref(false)

onMounted(async () => {
	sources.value = (await tryRead(() => api<MigrationSource[]>("GET", `/products/${props.id}/sources`))).value ?? []
	if (sources.value[0]?.reason) sourceId.value = sources.value[0].packageId
})
async function save() {
	busy.value = true
	if (
		(
			await attempt(
				() => api("POST", `/products/${props.id}/source`, { sourceId: sourceId.value }),
				"移行しました。",
			)
		).ok
	)
		emit("close")
	busy.value = false
}
</script>

<template>
	<BaseModal title="手動管理の商品からの移行" @close="emit('close')">
		<p>選択した商品の情報を「{{ name }}」に引き継ぎ、移行元を一覧から除外します。</p>
		<p v-if="sources && !sources.length" class="empty small">移行可能な商品はありません。</p>
		<SourceSelect v-else v-model="sourceId" :sources="sources ?? []" :disabled="!sources" />
		<template #footer
			><UButton class="ml-auto" @click="emit('close')">キャンセル</UButton
			><UButton icon="i-lucide-check" variant="solid" :disabled="busy || !sourceId" @click="save"
				>移行</UButton
			></template
		>
	</BaseModal>
</template>

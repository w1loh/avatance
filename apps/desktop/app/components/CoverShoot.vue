<script setup lang="ts">
const props = defineProps<{ projectId: string; snapshot: () => string | null; disabled: boolean }>()
const { toast } = useNotice()
const { setCover } = useProjectActions()

async function shoot() {
	const image = props.snapshot()
	if (!image) return toast("画面に何も写っていません。", true)
	if ((await setCover(props.projectId, image)).ok) toast("サムネイルに設定しました。")
}
</script>

<template>
	<div class="shoot">
		<UButton icon="i-lucide-camera" :disabled="disabled" @click="shoot">この構図をサムネイルに設定</UButton>
		<HelpTip text="表示中の向きと大きさのまま、中央を正方形に切り取ってプロジェクトのサムネイルにします。" />
	</div>
</template>

<style scoped>
.shoot {
	display: flex;
	align-items: center;
	gap: 6px;
}
</style>

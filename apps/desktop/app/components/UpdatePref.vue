<script setup lang="ts">
defineProps<{ enabled: boolean }>()
const emit = defineEmits<{ toggle: [enabled: boolean] }>()
const update = useUpdate()
const { info, checking, installing } = update
const status = computed(() => {
	if (checking.value) return "確認しています。"
	if (!info.value) return "未確認です。"
	if (info.value.newer) return `新しいバージョン ${info.value.latest} があります。`
	return info.value.latest ? "最新のバージョンです。" : "公開しているバージョンはまだありません。"
})
</script>

<template>
	<div class="pref">
		<h3>更新</h3>
		<div>
			<p>{{ status }}</p>
			<div class="row">
				<UButton icon="i-lucide-refresh-cw" :loading="checking" @click="update.check()">更新を確認</UButton>
				<UButton
					v-if="info?.newer"
					icon="i-lucide-download"
					variant="solid"
					:loading="installing"
					@click="update.install()"
					>更新する</UButton
				>
			</div>
			<FoldSection v-if="info?.notes" :title="`バージョン ${info.latest} の変更点`" :open="info.newer">
				<ReleaseNotes :text="info.notes" />
			</FoldSection>
			<CheckField
				:model-value="enabled"
				label="起動時に更新を確認"
				tip="起動時に GitHub から最新のバージョンの番号と変更点を取得します。素材や商品の情報は送信しません。"
				@update:model-value="emit('toggle', $event)"
			/>
		</div>
	</div>
</template>

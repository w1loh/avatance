<script setup lang="ts">
import type { SellerVariant } from "~~/shared/types"

const props = defineProps<{ variant: SellerVariant }>()
const { state } = useSync()
const { addHashes, addFiles } = useSeller()
const picks = computed(() =>
	state.value!.inbox.map((f) => ({
		label: f.name,
		description: formatSize(f.size),
		icon: "i-lucide-file-archive",
		onSelect: () => {
			addHashes(props.variant, [{ sha256: f.hash, version: f.suggestion.version }])
		},
	})),
)
const empty = computed(() => !props.variant.versions.some((v) => v.state === "draft" && v.files.length))
</script>

<template>
	<p v-if="empty" class="note">BOOTH に登録したものと同じ ZIP を選択するか、この画面にドロップしてください。</p>
	<div class="row">
		<FileButton accept=".zip,.unitypackage" @choose="addFiles" />
		<UDropdownMenu v-if="picks.length" :items="picks" :ui="{ content: 'max-h-80 max-w-100' }"
			><UButton icon="i-lucide-inbox" trailing-icon="i-lucide-chevron-down"
				>未整理から追加</UButton
			></UDropdownMenu
		>
	</div>
</template>

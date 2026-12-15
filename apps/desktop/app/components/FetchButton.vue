<script setup lang="ts">
import type { IndexRelease } from "~~/shared/types"

const props = defineProps<{ packageId: string; release: IndexRelease }>()
const { waiting } = useSync()
const { attempt } = useNotice()
const running = computed(() =>
	waiting.value.some((j) => !j.error && j.packageId === props.packageId && j.version === props.release.version),
)
const start = () => attempt(() => api("POST", `/indexes/${props.packageId}/fetch`, { version: props.release.version }))
</script>

<template>
	<UButton icon="i-lucide-download" :loading="running" :disabled="running || release.ready" @click="start">{{
		release.ready ? "取得済み" : running ? "待機中…" : "BOOTH から取得"
	}}</UButton>
</template>

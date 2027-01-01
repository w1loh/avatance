<script setup lang="ts">
import { PREFAB } from "~~/shared/types"
import type { FileNode } from "~/composables/useFileTree"

const props = defineProps<{ node: FileNode }>()
const { file, path, pack, name } = props.node
const request = { base: `/api/files/${file.hash}`, path, pack, prefab: PREFAB.test(name) }
</script>

<template>
	<ModelView :request="request" :name="name" />
</template>

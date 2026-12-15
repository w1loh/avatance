<script setup lang="ts">
import type { InstallRequest } from "~/types"

defineOptions({ inheritAttrs: false })
const props = defineProps<{ request: InstallRequest }>()
const { installRequest } = useRequests()
const open = () => {
	installRequest.value = props.request
}
</script>

<template>
	<UTooltip :text="ASSETS_INSTALL_TIP"
		><UButton icon="i-lucide-folder-input" v-bind="$attrs" @click="open"
			><slot>Assets 導入</slot></UButton
		></UTooltip
	>
</template>

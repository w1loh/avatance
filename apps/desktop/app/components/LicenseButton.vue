<script setup lang="ts">
const props = defineProps<{ view: LicenseView | null; label?: string }>()
const open = ref(false)
const tip = computed(() => (props.view ? "利用規約を表示" : NO_LICENSE))
</script>

<template>
	<UTooltip :text="tip"
		><span class="inline-flex"
			><UButton
				icon="i-lucide-scale"
				:aria-label="label ? undefined : tip"
				:disabled="!view"
				@click="open = true"
				>{{ label }}</UButton
			></span
		></UTooltip
	>
	<LicenseModal v-if="open && view" :view @close="open = false" />
</template>

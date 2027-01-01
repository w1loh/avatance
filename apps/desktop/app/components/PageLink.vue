<script setup lang="ts">
const props = defineProps<{ url: string }>()
const { attempt } = useNotice()
const open = () => attempt(() => api("POST", "/pages/open", { url: props.url }))
</script>

<template>
	<UButton
		variant="link"
		size="xs"
		class="inline p-0 text-left text-[length:inherit] break-all underline underline-offset-2"
		:title="url"
		@click="open"
		><slot>{{ url }}</slot></UButton
	>
</template>

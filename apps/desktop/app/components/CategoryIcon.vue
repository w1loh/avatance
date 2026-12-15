<script setup lang="ts">
const { id } = defineProps<{ id?: string | null }>()
const { state } = useSync()
const name = computed(() => state.value!.categories.find((c) => c.id === id)?.name)
</script>

<template>
	<UIcon
		v-if="id && name"
		:name="categoryIcon(id)"
		class="category-icon"
		role="img"
		:aria-label="name"
		:title="name"
	/>
</template>

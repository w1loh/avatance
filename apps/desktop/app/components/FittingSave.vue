<script setup lang="ts">
const { avatars, avatarId, garments } = useFittingAvatar()
const { create } = useSets()
const naming = ref(false)
const saving = ref(false)
const avatarName = computed(() => avatars.value.find(({ id }) => id === avatarId.value)?.name ?? "")

async function save(name: string) {
	saving.value = true
	const items = garments.value.map(({ productId, prefab: { releaseId } }) => ({ productId, releaseId, entries: [] }))
	if (await create(name, items, false)) naming.value = false
	saving.value = false
}
</script>

<template>
	<UTooltip text="アバターと着用中の商品を、試着したバージョンで保存します。部品とシェイプキーの調整は保存しません。"
		><UButton icon="i-lucide-layers" :disabled="!garments.length" @click="naming = true"
			>セットとして保存</UButton
		></UTooltip
	>
	<NameModal
		v-if="naming"
		title="セットとして保存"
		:name="`${avatarName}のコーデ`"
		:busy="saving"
		@save="save"
		@close="naming = false"
	/>
</template>

<script setup lang="ts">
const props = defineProps<{ facet: "avatars" | "tags"; names: string[]; ids: string[] }>()
const ADD = { avatars: "addAvatars", tags: "addTags" } as const
const { organize } = useProductActions()
const open = ref(false)
const text = ref("")
const listId = useId()
const label = computed(() => FACETS[props.facet])

async function submit() {
	const value = text.value.trim()
	if (!value) return
	const done = await organize(
		props.ids,
		{ [ADD[props.facet]]: [value] },
		`${label.value}「${value}」を追加しました。`,
	)
	if (!done.ok) return
	text.value = ""
	open.value = false
}
</script>

<template>
	<UPopover v-model:open="open" :content="{ side: 'top', align: 'start' }">
		<UButton :icon="FACET_ICONS[facet]" variant="ghost" class="px-2">{{ label }}</UButton>
		<template #content>
			<form class="row p-2" @submit.prevent="submit">
				<UInput
					v-model="text"
					class="w-52"
					autofocus
					:list="listId"
					maxlength="100"
					:placeholder="`${label}を追加`"
					:aria-label="`追加する${label}`"
				/> <datalist :id="listId"><option v-for="n in names" :key="n" :value="n" /></datalist>
				<UButton type="submit" variant="solid" :disabled="!text.trim()">追加</UButton>
			</form>
		</template>
	</UPopover>
</template>

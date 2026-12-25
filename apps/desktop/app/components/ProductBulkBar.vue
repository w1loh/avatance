<script setup lang="ts">
const marked = defineModel<string[]>({ required: true })
defineProps<{ trashed: boolean; hidden: boolean }>()
const { avatarNames, tagNames } = useSync()
const { restore, hide, trash, purge } = useProductActions()
const ADDABLE = ["avatars", "tags"] as const
const names = computed(() => ({ avatars: [...new Set(avatarNames.value)], tags: [...new Set(tagNames.value)] }))
const request = computed(() => ({ productIds: [...marked.value] }))
const { sets, links, moves, kinds, naming, createSet } = useProductMenus(() => marked.value)
</script>

<template>
	<SideScroll v-show="marked.length && !hidden" class="bulk dock">
		<strong>{{ marked.length }}件を選択中</strong>
		<UTooltip text="選択を解除（Esc）"
			><UButton icon="i-lucide-x" variant="ghost" class="text-muted" aria-label="選択を解除" @click="marked = []"
		/></UTooltip>
		<template v-if="trashed">
			<UButton icon="i-lucide-undo-2" @click="restore(marked)">復元</UButton>
			<UButton icon="i-lucide-trash-2" color="error" @click="purge(marked)">完全に削除</UButton>
		</template>
		<template v-else>
			<UDropdownMenu :items="moves" :ui="{ content: 'max-h-80' }"
				><UButton icon="i-lucide-folder-input" variant="ghost" class="px-2">フォルダ</UButton></UDropdownMenu
			>
			<UDropdownMenu :items="kinds"
				><UButton icon="i-lucide-shapes" variant="ghost" class="px-2">種類</UButton></UDropdownMenu
			>
			<BulkAdd v-for="facet in ADDABLE" :key="facet" :facet="facet" :names="names[facet]" :ids="marked" />
			<UDropdownMenu :items="sets" :ui="{ content: 'max-h-80' }"
				><UButton icon="i-lucide-layers" variant="ghost" class="px-2">セット</UButton></UDropdownMenu
			>
			<UDropdownMenu :items="links" :ui="{ content: 'max-w-80' }"
				><UButton icon="i-lucide-link" variant="ghost" class="px-2">Packages</UButton></UDropdownMenu
			>
			<AssetsInstallButton variant="ghost" class="px-2" :request="request">Assets</AssetsInstallButton>
		</template>
		<template v-if="!trashed" #end>
			<UTooltip :text="HIDE_TIP"
				><UButton
					icon="i-lucide-eye-off"
					variant="ghost"
					class="text-muted"
					aria-label="非表示にする"
					@click="hide(marked)"
			/></UTooltip>
			<UTooltip text="ゴミ箱へ"
				><UButton
					icon="i-lucide-trash-2"
					variant="ghost"
					color="error"
					aria-label="ゴミ箱へ"
					@click="trash(marked)"
			/></UTooltip>
		</template>
		<NameModal v-if="naming" title="新しいセット" @save="createSet" @close="naming = false" />
	</SideScroll>
</template>

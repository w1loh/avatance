<script setup lang="ts">
const marked = defineModel<string[]>({ required: true })
defineProps<{ trashed: boolean; hidden: boolean }>()
const { state, avatarNames, tagNames } = useSync()
const { organize, restore, trash, purge } = useProductActions()
const ADDABLE = ["avatars", "tags"] as const
const names = computed(() => ({ avatars: [...new Set(avatarNames.value)], tags: [...new Set(tagNames.value)] }))
const request = computed(() => ({ productIds: [...marked.value] }))
const { create, add, latest } = useSets()
const naming = ref(false)
const sets = computed(() => [
	...state.value!.sets.map((s) => ({
		label: s.name,
		icon: "i-lucide-layers",
		onSelect: () => {
			add(s.id, s.name, latest(marked.value))
		},
	})),
	{
		label: "新しいセット",
		icon: "i-lucide-plus",
		onSelect: () => {
			naming.value = true
		},
	},
])
async function createSet(name: string) {
	if (await create(name, latest(marked.value), false)) naming.value = false
}
function bulk(change: Record<string, unknown>, done: string) {
	return organize(marked.value, change, done)
}
const links = [
	{
		label: "Packages 導入を有効化",
		description: "VCC・ALCOM に VPM で連携します。外部への公開はありません。",
		icon: "i-lucide-link",
		onSelect: () => {
			bulk({ published: true }, "Packages 導入を有効にしました。")
		},
	},
	{
		label: "Packages 導入を無効化",
		description: "VCC・ALCOM のパッケージ一覧から除外します。プロジェクトに導入済みのものは維持されます。",
		icon: "i-lucide-unlink",
		onSelect: () => {
			bulk({ published: false }, "Packages 導入を無効にしました。")
		},
	},
]
const moves = computed(() =>
	[
		{ label: "フォルダなし", id: null, icon: "circle-dashed" },
		...state.value!.folders.map((f) => ({ label: f.name, id: f.id, icon: f.icon })),
	].map(({ label, id, icon }) => ({
		label,
		icon: `i-lucide-${icon}`,
		onSelect: () => {
			bulk({ folderId: id }, "移動しました。")
		},
	})),
)
const kinds = computed(() =>
	[...state.value!.categories, { id: null, name: "未設定" }].map(({ id, name }) => ({
		label: name,
		icon: id ? categoryIcon(id) : "i-lucide-circle-dashed",
		onSelect: () => {
			bulk({ categoryId: id }, "種類を変更しました。")
		},
	})),
)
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
			<UTooltip text="ゴミ箱へ"
				><UButton
					icon="i-lucide-trash-2"
					variant="ghost"
					color="error"
					aria-label="ゴミ箱へ"
					@click="trash(marked)"
			/></UTooltip>
		</template>
		<SetNameModal v-if="naming" title="新しいセット" @save="createSet" @close="naming = false" />
	</SideScroll>
</template>

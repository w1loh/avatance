<script setup lang="ts">
import type { AssetSet } from "~~/shared/types"
import type { InstallRequest } from "~/types"

const { setId, go } = useNav()
const { attempt, toast } = useNotice()
const { ask } = useModals()
const set = shallowRef<AssetSet | null>(null)
const renaming = ref(false)

async function load() {
	if (!setId.value) return
	try {
		set.value = await api<AssetSet>("GET", `/sets/${setId.value}`)
	} catch (error) {
		toast((error as Error).message, true)
		go("all")
	}
}
watch(setId, load, { immediate: true })
watch(revisionOf(["library", "indexes"]), load)

const request = computed((): InstallRequest => ({
	productIds: set.value?.items.map((i) => i.productId) ?? [],
	releases: Object.fromEntries(
		set.value?.items
			.filter((i) => i.releaseId)
			.map((i) => [i.productId, { releaseId: i.releaseId!, entries: i.entries }]) ?? [],
	),
}))
const path = computed(() => `/sets/${setId.value}`)
const saveNote = (note: string) => attempt(() => api("PATCH", path.value, { note }))
async function rename(name: string) {
	if ((await attempt(() => api("PATCH", path.value, { name }))).ok) renaming.value = false
}
async function remove() {
	if (!(await ask(`セット「${set.value!.name}」を削除します。商品は維持されます。`, "削除"))) return
	if ((await attempt(() => api("DELETE", path.value))).ok) go("all")
}
const more = [
	{ label: "名前を変更", icon: "i-lucide-pencil", onSelect: () => (renaming.value = true) },
	{ label: "セットを削除", icon: "i-lucide-trash-2", color: "error" as const, onSelect: remove },
]
</script>

<template>
	<section class="page">
		<PageBar>
			<header class="page-head">
				<h2>
					<UIcon name="i-lucide-layers" class="mr-1.5 size-4" />{{ set?.name
					}}<small v-if="set">{{ set.count }}</small>
				</h2>
				<span class="spacer" />
				<AssetsInstallButton variant="solid" :disabled="!set?.items.length" :request="request"
					>まとめて導入</AssetsInstallButton
				>
				<UDropdownMenu :items="more"
					><UButton icon="i-lucide-ellipsis" variant="ghost" aria-label="そのほかの操作"
				/></UDropdownMenu>
			</header>
		</PageBar>
		<template v-if="set">
			<DraftInput
				:value="set.note"
				class="page-memo"
				variant="ghost"
				placeholder="メモを入力"
				aria-label="メモ"
				:on-change="saveNote"
			/>
			<p v-if="!set.items.length" class="empty">
				一覧の商品をこのセットにドラッグするか、商品を選択して「セット」から追加してください。
			</p>
			<table v-else v-columns="'set-items'" class="list">
				<thead>
					<tr>
						<th data-grow>商品</th>
						<th data-width="260">バージョン</th>
						<th data-width="44" />
					</tr>
				</thead>
				<tbody>
					<SetItemRow v-for="item in set.items" :key="item.productId" :set-id="set.id" :item="item" />
				</tbody>
			</table>
		</template>
		<p v-else class="empty">読込中…</p>
		<SetNameModal
			v-if="renaming && set"
			title="名前を変更"
			:name="set.name"
			@save="rename"
			@close="renaming = false"
		/>
	</section>
</template>

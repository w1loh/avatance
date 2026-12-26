<script setup lang="ts">
import { FAVORITES, GENERIC_AVATAR, type Folder } from "~~/shared/types"

const { state, products, live, tagNames } = useSync()
const { view, folderId, go } = useNav()
const { attempt } = useNotice()
const { ask } = useModals()
const { organize, trash: discard } = useProductActions()
const { filters, clear } = useFilters()
const over = ref("")
const editing = ref<(Omit<Folder, "id"> & { id?: string }) | null>(null)
const trash = computed(() => products.value.filter((p) => p.deletedAt).length)

const tree = computed(() => {
	const rows: (Folder & { depth: number; count: number })[] = []
	const counts = new Map<string | null, number>()
	for (const { folderId } of live.value) counts.set(folderId, (counts.get(folderId) ?? 0) + 1)
	const visit = (parentId: string | null, depth: number) => {
		for (const folder of state.value?.folders.filter((f) => f.parentId === parentId) ?? []) {
			rows.push({ ...folder, depth, count: counts.get(folder.id) ?? 0 })
			visit(folder.id, depth + 1)
		}
	}
	visit(null, 0)
	return rows
})

const parents = computed(() => [
	{ label: "最上位", value: null as string | null },
	...tree.value
		.filter((f) => f.id !== editing.value?.id)
		.map((f) => ({ label: "　".repeat(f.depth) + f.name, value: f.id as string | null })),
])

async function save() {
	const { id, ...input } = editing.value!
	if ((await attempt(() => api(id ? "PATCH" : "POST", id ? `/folders/${id}` : "/folders", input))).ok)
		editing.value = null
}
async function remove({ id, name }: { id: string; name: string }) {
	if (!(await ask(`フォルダ「${name}」を削除します。内部の商品は維持されます。`, "削除"))) return
	if ((await attempt(() => api("DELETE", `/folders/${id}`))).ok) {
		if (folderId.value === id) go("all")
		editing.value = null
	}
}
function take(event: DragEvent) {
	over.value = ""
	const ids = readDraggedIds(event)
	if (ids) event.preventDefault()
	return ids
}
function dropped(event: DragEvent, change: Record<string, unknown>, done: string) {
	const ids = take(event)
	if (ids) return organize(ids, change, done)
}
function droppedTrash(event: DragEvent) {
	const ids = take(event)
	if (ids) return discard(ids)
}
function showAll() {
	clear()
	go("all")
}
function showTrash() {
	clear()
	go("trash")
}
</script>

<template>
	<SideMenu v-slot="{ pick }" @edit="editing = $event" @remove="remove">
		<nav class="side" @contextmenu.capture="pick">
			<NavButton
				icon="i-lucide-boxes"
				label="すべての商品"
				:count="live.length"
				:active="view === 'all' && !folderId && !facetNames.some((f) => filters[f].length)"
				@click="showAll"
			/>
			<NavButton
				icon="i-lucide-inbox"
				label="未整理"
				:count="state?.inbox.length || null"
				strong
				:active="view === 'inbox'"
				@click="go('inbox')"
			/>
			<NavButton icon="i-lucide-refresh-cw" label="更新の確認" :active="view === 'check'" @click="go('check')" />
			<NavButton
				icon="i-lucide-cuboid"
				label="Unity プロジェクト"
				:active="view === 'projects'"
				@click="go('projects')"
			/>
			<NavButton icon="i-lucide-shirt" label="試着室" :active="view === 'fitting'" @click="go('fitting')" />

			<div class="side-head">
				<span
					>フォルダ<HelpTip
						text="商品の保管場所です。1つの商品が所属可能なフォルダは1つです。一覧の商品をフォルダにドラッグすると、移動します。" /></span
				><UButton
					icon="i-lucide-plus"
					variant="ghost"
					class="text-muted"
					aria-label="フォルダを追加"
					@click="editing = { name: '', parentId: folderId, icon: 'folder' }"
				/>
			</div>
			<div v-for="f in tree" :key="f.id" class="folder" :style="{ '--depth': f.depth }">
				<NavButton
					:icon="`i-lucide-${f.icon}`"
					:label="f.name"
					:count="f.count"
					:active="folderId === f.id"
					:over="over === f.id"
					:data-menu="`folder:${f.id}`"
					@click="go('all', folderId === f.id ? null : f.id)"
					@dragover.prevent="over = f.id"
					@dragleave="over = ''"
					@drop="dropped($event, { folderId: f.id }, `「${f.name}」に移動しました。`)"
				/>
				<UButton
					icon="i-lucide-ellipsis"
					variant="ghost"
					class="folder-edit text-muted"
					:aria-label="`${f.name} を編集`"
					@click="editing = { id: f.id, name: f.name, parentId: f.parentId, icon: f.icon }"
				/>
			</div>

			<SetNav />

			<FacetList
				facet="avatars"
				:products="live"
				:names="[GENERIC_AVATAR]"
				help="クリックすると、そのアバターに対応する商品のみを表示します。複数選択した場合はいずれかに対応する商品が対象です。条件は商品一覧の上のメニューで変更可能です。再度クリックすると解除します。商品をドラッグすると、対応アバターに追加します。"
				empty="商品の詳細、または一覧で商品を選択して追加してください。"
				@drop="
					(event, name) => dropped(event, { addAvatars: [name] }, `対応アバターに「${name}」を追加しました。`)
				"
			/>
			<FacetList
				facet="tags"
				:products="live"
				:names="tagNames"
				help="クリックすると、そのタグの付いた商品のみを表示します。複数選択した場合はすべてのタグが付いた商品が対象です。条件は商品一覧の上のメニューで変更可能です。再度クリックすると解除します。商品をドラッグすると、タグを追加します。"
				empty="設定、または商品の詳細で追加してください。"
				@drop="(event, name) => dropped(event, { addTags: [name] }, `タグ「${name}」を追加しました。`)"
			/>

			<div class="side-foot">
				<NavButton
					icon="i-lucide-rss"
					label="配布インデックス"
					:count="state?.offers.length || null"
					strong
					:active="view === 'indexes'"
					@click="go('indexes')"
				/>
				<NavButton
					v-if="state?.settings.seller"
					icon="i-lucide-store"
					label="販売者"
					:active="view === 'seller'"
					@click="go('seller')"
				/>
				<NavButton
					icon="i-lucide-trash-2"
					label="ゴミ箱"
					:count="trash || null"
					:active="view === 'trash'"
					:over="over === 'trash'"
					@click="showTrash"
					@dragover.prevent="over = 'trash'"
					@dragleave="over = ''"
					@drop="droppedTrash"
				/>
				<NavButton icon="i-lucide-info" label="About" :active="view === 'about'" @click="go('about')" />
				<NavButton
					icon="i-lucide-settings"
					label="設定"
					:active="view === 'settings'"
					@click="go('settings')"
				/>
			</div>

			<BaseModal v-if="editing" :title="editing.id ? 'フォルダを編集' : 'フォルダを追加'" @close="editing = null">
				<form id="folder-form" class="form" @submit.prevent="save">
					<FieldRow label="名前"
						><div class="row">
							<IconPicker v-model="editing.icon" label="フォルダのアイコン" /><UInput
								v-model="editing.name"
								required
								maxlength="200"
								:autofocus="editing.id !== FAVORITES"
								:disabled="editing.id === FAVORITES"
							/></div
					></FieldRow>
					<FieldRow v-if="editing.id !== FAVORITES" label="場所"
						><SelectField v-model="editing.parentId" :items="parents"
					/></FieldRow>
					<p v-if="editing.id === FAVORITES" class="note">
						「お気に入り」は組み込みの項目のため、変更可能なのはアイコンのみです。
					</p>
					<p v-else-if="editing.id" class="note">フォルダを削除しても内部の商品は維持されます。</p>
				</form>
				<template #footer>
					<UButton
						v-if="editing.id && editing.id !== FAVORITES"
						icon="i-lucide-trash-2"
						color="error"
						@click="remove({ id: editing.id, name: editing.name })"
						>フォルダを削除</UButton
					>
					<UButton icon="i-lucide-save" class="ml-auto" variant="solid" type="submit" form="folder-form"
						>保存</UButton
					>
				</template>
			</BaseModal>
		</nav>
	</SideMenu>
</template>

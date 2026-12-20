<script setup lang="ts">
import type { ReleaseFile } from "~~/shared/types"
import type { FileAction, FileNode } from "~/composables/useFileTree"

const props = defineProps<{ title: string; folder: string; files: ReleaseFile[] }>()
const emit = defineEmits<{ close: [] }>()
const { attempt } = useNotice()
const { installUnity, placeUnity } = useUnity()
const { rows, open, loading, current, selected, toggle, move, start } = useFileTree(() => props.files)
const list = useTemplateRef<HTMLElement>("list")
const busy = ref("")
const wide = ref(false)
const uid = useId()
const active = computed(() => {
	const at = rows.value.findIndex((row) => row.node.key === current.value)
	return at < 0 ? undefined : `${uid}-${at}`
})

async function act(action: FileAction) {
	const node = selected.value!
	busy.value = action
	if (action === "unity") await installUnity(node.file.hash, node.source!)
	else if (action === "import")
		await (node.pack === null
			? placeUnity(node.file.hash, node.path, props.folder)
			: installUnity(node.file.hash, node.path, node.pack))
	else await attempt(() => api("POST", `/files/${node.file.hash}/open`, { path: node.path, action }))
	busy.value = ""
}
const actions = useFileActions(
	() => ({ node: selected.value, folder: props.folder, busy: busy.value }),
	(action) => void act(action),
)
function menu(key: string) {
	current.value = key
	return [actions.value]
}
function activate(node: FileNode) {
	if (isExpandable(node)) void toggle(node)
	else if (isOpenable(node)) void act("open")
}
function restore(event: KeyboardEvent) {
	if (!wide.value || isComposing(event)) return
	event.stopPropagation()
	wide.value = false
}
watch(wide, (now) => {
	if (!now) nextTick(() => list.value?.focus())
})
function keydown(event: KeyboardEvent) {
	const moved = move(event, (node) => isOpenable(node) && act("open"))
	if (moved) nextTick(() => list.value?.querySelector("[aria-selected=true]")?.scrollIntoView({ block: "nearest" }))
}

onMounted(start)
</script>

<template>
	<BaseModal :title="`ファイル構成 - ${title}`" :width="wide ? 'max-w-none' : 'max-w-300'" @close="emit('close')">
		<div class="explorer" :class="{ wide }" @keydown.esc="restore">
			<ListMenu v-slot="{ pick }" :items="menu">
				<div
					ref="list"
					class="tree"
					role="tree"
					tabindex="0"
					autofocus
					aria-label="ファイル構成"
					:aria-activedescendant="active"
					@keydown="keydown"
					@contextmenu.capture="pick"
				>
					<div
						v-for="({ node, depth }, at) in rows"
						:id="`${uid}-${at}`"
						:key="node.key"
						role="treeitem"
						:aria-level="depth + 1"
						:aria-selected="node.key === current"
						:aria-expanded="isExpandable(node) ? open.has(node.key) : undefined"
						:style="{ paddingLeft: `${depth * 16 + 4}px` }"
						:title="node.path || node.name"
						:data-menu="node.key"
						@click="current = node.key"
						@dblclick="activate(node)"
					>
						<button
							v-if="isExpandable(node)"
							type="button"
							tabindex="-1"
							:class="{ open: open.has(node.key) }"
							:aria-label="open.has(node.key) ? '閉じる' : '展開'"
							@click="toggle(node)"
							@dblclick.stop
						>
							<UIcon name="i-lucide-chevron-right" />
						</button>
						<i v-else />
						<UIcon :name="node.nested && open.has(node.key) ? 'i-lucide-folder-open' : node.icon" />
						<span class="truncate">{{ node.name }}</span>
						<small>{{
							loading.has(node.key) ? "読込中…" : node.size === null ? "" : formatSize(node.size)
						}}</small>
					</div>
				</div>
			</ListMenu>
			<FilePreview v-if="selected" :key="selected.key" v-model:wide="wide" :node="selected">
				<template #actions>
					<FileActions :node="selected" :folder="folder" :busy="busy" @act="act" />
				</template>
			</FilePreview>
		</div>
	</BaseModal>
</template>

<script setup lang="ts">
const { state } = useSync()
const { view, setId, openSet } = useNav()
const { create, add, latest } = useSets()
const over = ref("")
const naming = ref(false)

async function save(name: string) {
	if (await create(name, [])) naming.value = false
}
function dropped(event: DragEvent, id: string, name: string) {
	over.value = ""
	const ids = readDraggedIds(event)
	if (!ids) return
	event.preventDefault()
	return add(id, name, latest(ids))
}
</script>

<template>
	<div class="side-head">
		<span
			>セット<HelpTip
				text="商品の組み合わせです。アバターと衣装のコーデや、いつも使うギミックをまとめて保存し、プロジェクトに一括で導入できます。一覧の商品をドラッグすると追加します。" /></span
		><UButton
			icon="i-lucide-plus"
			variant="ghost"
			class="text-muted"
			aria-label="セットを追加"
			@click="naming = true"
		/>
	</div>
	<NavButton
		v-for="s in state?.sets ?? []"
		:key="s.id"
		icon="i-lucide-layers"
		:label="s.name"
		:count="s.count"
		:active="view === 'set' && setId === s.id"
		:over="over === s.id"
		:data-menu="`set:${s.id}`"
		@click="openSet(s.id)"
		@dragover.prevent="over = s.id"
		@dragleave="over = ''"
		@drop="dropped($event, s.id, s.name)"
	/>
	<NameModal v-if="naming" title="セットを追加" @save="save" @close="naming = false" />
</template>

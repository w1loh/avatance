<script setup lang="ts">
import type { AvatarScope, Definition } from "~~/shared/types"

const props = defineProps<{ kind: "categories" | "tags"; label: string }>()
const { state } = useSync()
const { attempt } = useNotice()
const { filters, category } = useFilters()
const { ask } = useModals()
const name = ref("")
const counts = computed(() => {
	const found = new Map<string, number>()
	for (const p of state.value!.products) {
		for (const key of props.kind === "tags" ? p.tags : p.categoryId ? [p.categoryId] : [])
			found.set(key, (found.get(key) ?? 0) + 1)
	}
	return found
})
const count = (item: Definition) => counts.value.get(props.kind === "tags" ? item.name : item.id) ?? 0

async function add() {
	if (
		(
			await attempt(
				() => api("POST", `/${props.kind}`, { name: name.value }),
				`${props.label}「${name.value.trim()}」を追加しました。`,
			)
		).ok
	)
		name.value = ""
}
async function rename(item: Definition, value: string) {
	const next = value.trim()
	if (
		next &&
		next !== item.name &&
		(await attempt(() => api("PATCH", `/${props.kind}/${item.id}`, { name: next }), "名前を変更しました。")).ok
	) {
		if (props.kind === "tags") filters.tags = filters.tags.map((tag) => (tag === item.name ? next : tag))
	}
}
function setIcon(item: Definition, icon: string) {
	return attempt(() => api("PATCH", `/tags/${item.id}`, { name: item.name, icon }))
}
function setScope(item: Definition, avatarScope: AvatarScope) {
	return attempt(() => api("PATCH", `/categories/${item.id}`, { name: item.name, avatarScope }))
}
async function remove(item: Definition) {
	const used = count(item)
	if (
		used &&
		!(await ask(`${props.label}「${item.name}」を削除し、${used}件の商品から割り当てを解除します。`, "削除"))
	)
		return
	if (
		!(
			await attempt(
				() => api("DELETE", `/${props.kind}/${item.id}`),
				`${props.label}「${item.name}」を削除しました。`,
			)
		).ok
	)
		return
	if (props.kind === "tags") filters.tags = filters.tags.filter((tag) => tag !== item.name)
	else if (category.value === item.id) category.value = null
}
</script>

<template>
	<div class="definitions" :class="{ scoped: kind === 'categories' }">
		<ul v-if="state![kind].length">
			<li v-for="item in state![kind]" :key="item.id">
				<IconPicker
					v-if="item.icon"
					:model-value="item.icon"
					variant="ghost"
					:label="`${label}「${item.name}」のアイコン`"
					@update:model-value="setIcon(item, $event)"
				/>
				<UIcon v-else :name="categoryIcon(item.id)" class="mx-1.5 size-4 flex-none" />
				<DraftInput
					variant="ghost"
					:value="item.name"
					maxlength="100"
					:aria-label="`${label}「${item.name}」の名前`"
					@change="rename(item, $event)"
					@keydown.enter="!isComposing($event) && ($event.target as HTMLElement).blur()"
				/>
				<SelectField
					v-if="item.avatarScope"
					variant="ghost"
					class="w-32 flex-none"
					:items="AVATAR_SCOPES"
					:model-value="item.avatarScope"
					:aria-label="`${label}「${item.name}」の対象`"
					@update:model-value="setScope(item, $event)"
				/>
				<small>{{ count(item) }}件</small>
				<UButton
					icon="i-lucide-x"
					variant="ghost"
					class="text-muted"
					:aria-label="`${label}「${item.name}」を削除`"
					@click="remove(item)"
				/>
			</li>
		</ul>
		<p v-else class="note">{{ label }}は未登録です。</p>
		<form class="row" @submit.prevent="add">
			<UInput
				v-model="name"
				required
				maxlength="100"
				:placeholder="`${label}の名前`"
				:aria-label="`追加する${label}`"
			/><UButton icon="i-lucide-plus" type="submit" :disabled="!name.trim()">追加</UButton>
		</form>
	</div>
</template>

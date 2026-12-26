<script setup lang="ts">
import { GENERIC_AVATAR, type Avatar } from "~~/shared/types"

const { state } = useSync()
const { attempt } = useNotice()
const { saveAvatar, removeAvatar } = useLabels()
const { values } = useFilters()
const text = ref("")
const editing = ref<{ old?: Avatar; name: string; aliases: string[] } | null>(null)
const counts = computed(() => {
	const found = new Map<string, number>()
	for (const name of state.value!.products.flatMap((p) => values(p, "avatars")))
		found.set(name, (found.get(name) ?? 0) + 1)
	return found
})
const items = computed(() => {
	const word = foldText(text.value.trim())
	return state.value!.avatars.filter((a) => [a.name, ...a.aliases].some((name) => foldText(name).includes(word)))
})

async function save() {
	const { old, name, aliases } = editing.value!
	if (await saveAvatar(old, name, aliases)) editing.value = null
}
async function remove() {
	if (await removeAvatar(editing.value!.old!)) editing.value = null
}
</script>

<template>
	<div class="definitions">
		<div class="row dictionary-search">
			<UInput
				v-model="text"
				type="search"
				icon="i-lucide-search"
				placeholder="名前または別名で検索"
				aria-label="アバター辞書を検索"
			/><UButton icon="i-lucide-plus" @click="editing = { name: text.trim(), aliases: [] }">追加</UButton>
		</div>
		<ul v-if="items.length">
			<li v-for="item in items" :key="item.id">
				<button
					type="button"
					class="avatar-entry"
					:aria-label="`「${item.name}」を編集`"
					@click="editing = { old: item, name: item.name, aliases: [...item.aliases] }"
				>
					<span>{{ item.name }}<small>{{ item.aliases.join("、") }}</small></span
					><small v-if="counts.get(item.name)">{{ counts.get(item.name) }}件</small>
				</button>
			</li>
		</ul>
		<p v-else class="note">一致するアバターがありません。</p>

		<BaseModal v-if="editing" :title="editing.old ? 'アバターを編集' : 'アバターを追加'" @close="editing = null">
			<form id="avatar-form" class="form" @submit.prevent="save">
				<FieldRow
					label="名前"
					tip="一覧や対応アバターに表示する名前です。変更すると、設定済みの商品にも反映し、以前の名前を別名に追加します。"
					><UInput
						v-model="editing.name"
						required
						maxlength="100"
						:autofocus="!editing.old"
						:disabled="editing.old?.name === GENERIC_AVATAR"
				/></FieldRow>
				<FieldRow
					label="別名"
					tip="英字表記や略称です。ファイル名、商品名、BOOTH のタグに含まれる場合に、このアバターとして検出します。大文字と小文字、ひらがなとカタカナは区別していません。"
					><TagInput v-model="editing.aliases" label="別名" placeholder="入力して Enter"
				/></FieldRow>
				<p v-if="editing.old?.name === GENERIC_AVATAR" class="note">
					「{{ GENERIC_AVATAR }}」は組み込みの項目のため、変更可能なのは別名のみです。
				</p>
			</form>
			<template #footer>
				<UButton
					v-if="editing.old && editing.old.name !== GENERIC_AVATAR"
					icon="i-lucide-trash-2"
					color="error"
					@click="remove"
					>削除</UButton
				>
				<UButton
					icon="i-lucide-save"
					class="ml-auto"
					variant="solid"
					type="submit"
					form="avatar-form"
					:disabled="!editing.name.trim()"
					>保存</UButton
				>
			</template>
		</BaseModal>
	</div>
</template>

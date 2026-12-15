<script setup lang="ts">
const form = defineModel<{ category: string; tags: string[]; adult: boolean }>({ required: true })
const { state, tagNames } = useSync()
const categories = computed(() => [
	{ label: "未設定", value: "" },
	...state.value!.categories.map((c) => ({ label: c.name, value: c.name })),
])
</script>

<template>
	<div class="columns">
		<FieldRow label="種類" tip="購入者の一覧での分類の初期値です。"
			><SelectField v-model="form.category" :items="categories"
		/></FieldRow>
		<FieldRow
			label="推奨タグ"
			tip="購入者の検索対象に追加し、タグの候補として表示します。入力して Enter で追加してください。"
			><TagInput v-model="form.tags" label="推奨タグ" :suggestions="tagNames"
		/></FieldRow>
	</div>
	<CheckField v-model="form.adult" label="R-18 の商品" />
</template>

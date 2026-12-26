<script setup lang="ts">
import type { FittingState } from "~/composables/useFitting"

const props = defineProps<{ fitting: FittingState }>()
const { avatars, avatarId, room, problem, worn, choose, toggle } = props.fitting
const { product } = useSync()
const query = ref("")
const choices = computed(() => avatars.value.map(({ id, name }) => ({ label: name, value: id })))
const items = computed(() =>
	(room.value?.items ?? [])
		.flatMap((item) => {
			const summary = product(item.productId)
			return summary ? [{ item, summary }] : []
		})
		.sort((a, b) => a.summary.name.localeCompare(b.summary.name, "ja")),
)
const shown = computed(() => {
	const word = foldText(query.value.trim())
	return items.value.filter(({ summary }) => foldText(`${summary.name} ${summary.shop}`).includes(word))
})
</script>

<template>
	<div class="rack">
		<SelectField
			:model-value="avatarId"
			:items="choices"
			icon="i-lucide-user-round"
			aria-label="アバター"
			@update:model-value="choose"
		/>
		<UInput
			v-if="items.length"
			v-model="query"
			type="search"
			icon="i-lucide-search"
			placeholder="衣装を検索"
			aria-label="衣装を検索"
		/>
		<p v-if="!room && !problem" class="note" role="status">衣装を確認しています</p>
		<p v-else-if="room && !items.length" class="note">
			試着できる衣装がありません。対象は、対応アバターを設定した商品のうち prefab と FBX を含むものです。
		</p>
		<p v-else-if="room && !shown.length" class="note">一致する衣装がありません。</p>
		<ul v-else aria-label="衣装">
			<li v-for="{ item, summary } in shown" :key="item.productId">
				<button type="button" :aria-pressed="worn.has(item.productId)" @click="toggle(item)">
					<ProductCell :product="summary" :name="summary.name" :note="summary.shop" />
					<UIcon v-if="worn.has(item.productId)" name="i-lucide-check" />
				</button>
			</li>
		</ul>
	</div>
</template>

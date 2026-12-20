<script setup lang="ts">
import type { InboxFile } from "~~/shared/types"

const props = defineProps<{ file: InboxFile; marked: boolean }>()
defineEmits<{ mark: [] }>()
const { product } = useSync()
const { releaseRequest } = useRequests()
const { exclude } = useProductActions()
const owner = computed(() => product(props.file.suggestion.productId))
</script>

<template>
	<tr :data-mark="file.hash">
		<td>
			<RowCheck :checked="marked" :label="`${file.name} を選択`" @change="$emit('mark')" />
		</td>
		<td>
			{{ file.name }}
			<p v-if="file.inspection.error" class="problem">{{ file.inspection.error }}</p>
		</td>
		<td>
			<ProductCell
				:product="owner ?? file.suggestion.booth"
				:name="owner?.name ?? `新規: ${file.suggestion.name}`"
				:note="
					[owner?.shop ?? file.suggestion.booth?.shop, shortList(file.suggestion.avatars)]
						.filter(Boolean)
						.join(' / ')
				"
			/>
		</td>
		<td>{{ file.suggestion.version }}</td>
		<td>{{ formatSize(file.size) }}</td>
		<td>{{ formatDate(file.createdAt) }}</td>
		<td>
			<div class="actions end">
				<UTooltip
					v-if="file.suggestion.booth"
					text="この商品のファイルを未整理から除外し、今後ダウンロードを検知しても登録しません。VRChat 以外の商品などに使用します。"
					><UButton
						icon="i-lucide-ban"
						aria-label="除外"
						@click="exclude(file.suggestion.booth.itemId, file.suggestion.name)" /></UTooltip
				><UButton icon="i-lucide-package-plus" @click="releaseRequest = { hashes: [file.hash] }"
					>リリースを作成</UButton
				>
			</div>
		</td>
	</tr>
</template>

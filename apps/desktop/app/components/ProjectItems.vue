<script setup lang="ts">
import type { ProjectItem } from "~~/shared/types"
import type { ItemAction } from "./ProjectItemRow.vue"

defineProps<{ items: ProjectItem[]; missing: boolean }>()
const emit = defineEmits<{ action: [item: ProjectItem, kind: ItemAction] }>()
const { product } = useSync()
const { selected } = useNav()
</script>

<template>
	<table v-columns="'project-items'" class="list project-items">
		<thead>
			<tr>
				<th data-grow>商品</th>
				<th data-width="120">
					バージョン<HelpTip
						text="Avatance に登録済みのリリースとの比較結果です。販売者が照合用の情報を公開している場合は、手持ちにないバージョンも判定します。内容の一致が同数の場合は候補を併記します。"
					/>
				</th>
				<th data-width="170">
					状態<HelpTip
						text="「変更」は登録済みのファイルと内容が異なる素材の数です。Unity での編集や自動保存でも発生します。画像やモデルの内容も異なる場合は「手持ちのバージョンと不一致」と表示します。"
					/>
				</th>
				<th data-width="130">場所</th>
				<th class="size" data-width="80">容量</th>
				<th data-fixed data-width="36"><span class="sr-only">操作</span></th>
			</tr>
		</thead>
		<tbody>
			<ProjectItemRow
				v-for="item in items"
				:key="`${item.place}/${item.packageId}`"
				:item="item"
				:product="product(item.productId)"
				:on="selected === item.productId"
				:missing="missing"
				@select="selected = item.productId"
				@action="emit('action', item, $event)"
			/>
		</tbody>
	</table>
</template>

<style scoped>
.size {
	text-align: right;
	white-space: nowrap;
}
</style>

<script setup lang="ts">
import type { ProjectDetail } from "~~/shared/types"

defineProps<{ projectId: string; items: ProjectDetail["mistaken"] }>()
const { setMistaken } = useProjectActions()
</script>

<template>
	<p class="note lead">
		誤判定として外した商品です。件数、更新、商品の「導入先」に含めていません。Avatance
		から導入すると自動で戻ります。
	</p>
	<ul class="pref-items">
		<li v-for="item in items" :key="item.packageId">
			<span>{{ item.name }}</span>
			<UButton
				icon="i-lucide-undo-2"
				:aria-label="`「${item.name}」を一覧に戻す`"
				@click="setMistaken(projectId, item, false)"
				>一覧に戻す</UButton
			>
		</li>
	</ul>
</template>

<style scoped>
.lead {
	margin-block: 8px;
}
</style>

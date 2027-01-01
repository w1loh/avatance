<script setup lang="ts">
import type { ProgramReport } from "~~/shared/types"
import { programAlert, programRows } from "~/utils/programs"

const props = defineProps<{ report: ProgramReport }>()
const rows = computed(() => programRows(props.report))
const alert = computed(() => programAlert(props.report))
</script>

<template>
	<div class="programs" role="status">
		<p v-if="alert" class="banner">{{ alert }}</p>
		<p v-else-if="!rows.length" class="note">
			プログラムを{{ report.total }}件含みます。自動で動く記述は見つかりませんでした。
		</p>
		<FoldSection v-if="rows.length" :title="`プログラムの記述（${rows.length}）`">
			<FoldSection v-for="row in rows" :key="row.key" :title="`${row.label}（${row.count}件）`"
				><ul class="paths">
					<li v-for="path in row.paths" :key="path">{{ path }}</li>
				</ul></FoldSection
			>
		</FoldSection>
		<p class="note">
			記述から機械的に抜き出した参考情報です。見落としや、問題のないものも含まれます。安全性を保証するものではありません。
		</p>
	</div>
</template>

<style scoped>
.programs {
	display: grid;
	gap: 6px;
}
</style>

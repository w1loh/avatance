<script setup lang="ts">
import type { InstallCheck } from "~~/shared/types"

defineProps<{ check: InstallCheck }>()
</script>

<template>
	<div v-if="check.needs.length" role="status">
		<p class="problem">必要なパッケージが不足しています。VCC・ALCOM で追加してください。</p>
		<ul class="paths">
			<li v-for="need in check.needs" :key="`${need.name} ${need.range}`">{{ needText(need) }}</li>
		</ul>
	</div>
	<p v-if="check.variants.length" class="note" role="status">
		同じ商品の「{{
			check.variants.join("」「")
		}}」を導入済みです。共通のファイルを上書きすると、今回選択した内容に置き換わります。
	</p>
	<ProgramNotes v-if="check.programs" :report="check.programs" />
</template>

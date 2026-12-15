<script setup lang="ts">
import { useData, withBase } from "vitepress"
import { computed } from "vue"
import type { Release } from "../release"

const { theme } = useData()
const release = computed(() => theme.value.release as Release | null)
</script>

<template>
	<div class="buttons">
		<a v-if="release" class="primary" :href="release.url" download>ダウンロード</a>
		<a v-else class="primary" :href="withBase('/guide/install')">導入手順</a>
		<a :href="withBase('/guide/quickstart')">クイックスタート</a>
	</div>
	<small v-if="release" class="release">バージョン {{ release.version }}・{{ release.published }} 公開</small>
</template>

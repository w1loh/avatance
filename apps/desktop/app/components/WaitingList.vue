<script setup lang="ts">
const { waiting } = useSync()
const { attempt } = useNotice()
</script>

<template>
	<section v-for="job in waiting" :key="job.key" class="banner" :class="{ error: job.error }">
		<div>
			<strong>{{ job.name }} {{ job.version }}</strong>
			<span v-if="job.error">{{ job.error }}</span>
			<span v-else-if="job.received < job.total"
				>ブラウザでのダウンロードを待機中です（{{ job.received }} / {{ job.total }}）。BOOTH
				から取得したファイルのドロップでも続行可能です。</span
			>
			<span v-else>Packages 導入用のパッケージを作成中です。</span>
		</div>
		<UButton @click="attempt(() => api('POST', `/waiting/${job.key}/dismiss`))">{{
			job.error ? "閉じる" : "取消"
		}}</UButton>
	</section>
</template>

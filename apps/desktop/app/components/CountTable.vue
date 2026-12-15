<script setup lang="ts">
defineProps<{
	columns: string
	head: string
	unit?: string
	rows: { key: string; label: string; value: string | number }[]
}>()
</script>

<template>
	<table v-columns="columns" class="list">
		<thead>
			<tr>
				<th data-grow>{{ head }}</th>
				<th data-width="100">{{ unit ?? "ファイル" }}</th>
			</tr>
		</thead>
		<tbody>
			<tr v-for="row in rows" :key="row.key">
				<td>{{ row.label }}</td>
				<td class="date">{{ row.value }}</td>
			</tr>
		</tbody>
	</table>
</template>

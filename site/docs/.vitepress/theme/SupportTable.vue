<script setup lang="ts">
import Icon from "./Icon.vue"
import { support } from "./landing"
</script>

<template>
	<table class="support">
		<thead>
			<tr>
				<th>機能</th>
				<th>すべての商品</th>
				<th><code>.avatance</code> 対応の商品</th>
			</tr>
		</thead>
		<tbody>
			<tr v-for="row in support" :key="row[0]">
				<th>{{ row[0] }}</th>
				<td v-for="(cell, i) in row.slice(1)" :key="i">
					<Icon v-if="cell === true" name="check" /><span v-else>{{ cell }}</span>
				</td>
			</tr>
		</tbody>
	</table>
</template>

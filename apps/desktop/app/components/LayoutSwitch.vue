<script setup lang="ts">
import type { ListLayout } from "~/composables/useListLayout"

const layout = defineModel<ListLayout>({ required: true })
const CHOICES: { value: ListLayout; label: string; icon: string }[] = [
	{ value: "card", label: "画像", icon: "i-lucide-layout-grid" },
	{ value: "list", label: "リスト", icon: "i-lucide-list" },
]
</script>

<template>
	<div class="flex" role="group" aria-label="表示">
		<UButton
			v-for="{ value, label, icon } in CHOICES"
			:key="value"
			:icon="icon"
			variant="ghost"
			active-variant="soft"
			:active="layout === value"
			:aria-label="label"
			:aria-pressed="layout === value"
			@click="layout = value"
		/>
	</div>
</template>

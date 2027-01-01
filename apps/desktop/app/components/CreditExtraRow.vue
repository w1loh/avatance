<script setup lang="ts">
import { CREDIT_EXTRA_LIMITS, type CreditExtra } from "~~/shared/types"

const props = defineProps<{ entry: CreditExtra; index: number }>()
const emit = defineEmits<{ edit: [change: Partial<CreditExtra>]; remove: [] }>()
const title = computed(() => props.entry.name.trim() || `${props.index + 1}件目`)
const field = (key: keyof CreditExtra) =>
	computed({ get: () => props.entry[key], set: (value) => emit("edit", { [key]: value }) })
const name = field("name")
const by = field("by")
const url = field("url")
</script>

<template>
	<li>
		<UInput
			v-model="name"
			:maxlength="CREDIT_EXTRA_LIMITS.text"
			placeholder="名前"
			:aria-label="`${title}の名前`"
		/>
		<UInput v-model="by" :maxlength="CREDIT_EXTRA_LIMITS.text" placeholder="作者" :aria-label="`${title}の作者`" />
		<UButton
			icon="i-lucide-x"
			variant="ghost"
			class="text-muted"
			:aria-label="`${title}を削除`"
			@click="emit('remove')"
		/>
		<UInput
			v-model="url"
			class="url"
			:maxlength="CREDIT_EXTRA_LIMITS.url"
			placeholder="URL"
			:aria-label="`${title}の URL`"
		/>
	</li>
</template>

<style scoped>
li {
	display: grid;
	grid-template-columns: minmax(0, 3fr) minmax(0, 2fr) auto;
	gap: 4px;
}
.url {
	grid-column: 1 / 3;
}
</style>

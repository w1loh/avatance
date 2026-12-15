<script setup lang="ts">
import { LABEL_ICONS } from "~~/shared/types"

defineProps<{ label: string; variant?: "outline" | "ghost" }>()
const model = defineModel<string>({ required: true })
const open = ref(false)
function choose(icon: string) {
	open.value = false
	if (icon !== model.value) model.value = icon
}
</script>

<template>
	<UPopover v-model:open="open" :content="{ align: 'start', sideOffset: 4 }">
		<UButton :icon="`i-lucide-${model}`" :variant="variant ?? 'outline'" :aria-label="label" />
		<template #content>
			<div class="icon-grid" role="group" :aria-label="label">
				<UButton
					v-for="(name, icon) in LABEL_ICONS"
					:key="icon"
					:icon="`i-lucide-${icon}`"
					variant="ghost"
					active-variant="soft"
					:active="model === icon"
					:aria-pressed="model === icon"
					:aria-label="name"
					:title="name"
					@click="choose(icon)"
				/>
			</div>
		</template>
	</UPopover>
</template>

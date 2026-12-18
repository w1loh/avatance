<script setup lang="ts">
const props = defineProps<{ title?: string; open?: boolean; tip?: string }>()
const shown = ref(props.open)
watch(
	() => props.open,
	(open) => {
		if (open) shown.value = true
	},
)
</script>

<template>
	<div class="fold">
		<div class="fold-head">
			<button type="button" :aria-expanded="shown" @click="shown = !shown">
				<UIcon name="i-lucide-chevron-right" /><slot name="title"><span>{{ title }}</span></slot>
			</button>
			<HelpTip v-if="tip" :text="tip" />
		</div>
		<Transition name="fold"
			><div v-show="shown" class="fold-body"><slot /></div
		></Transition>
	</div>
</template>

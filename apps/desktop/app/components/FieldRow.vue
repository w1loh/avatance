<script setup lang="ts">
defineProps<{ label: string; tip?: string; inline?: boolean; source?: string }>()
</script>

<template>
	<UFormField
		:orientation="inline ? 'horizontal' : 'vertical'"
		:ui="
			inline
				? {
						root: 'grid grid-cols-[104px_minmax(0,1fr)] gap-0 items-start justify-items-stretch',
						label: 'leading-7 text-muted',
					}
				: {}
		"
	>
		<template #label>{{ label }}<HelpTip v-if="tip" :text="tip" /></template>
		<template v-if="source" #hint><SourceBadge :source="source" /></template>
		<slot />
	</UFormField>
</template>

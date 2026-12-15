<script setup lang="ts">
defineProps<{
	label: string
	icon?: string
	count?: number | null
	active?: boolean
	over?: boolean
	strong?: boolean
	dim?: boolean
	pressed?: boolean
}>()
</script>

<template>
	<UButton
		block
		variant="ghost"
		:active="active"
		active-variant="soft"
		:aria-current="(!pressed && active) || undefined"
		:aria-pressed="pressed ? !!active : undefined"
		class="justify-between px-2.5"
		:class="{ 'outline-2 -outline-offset-2 outline-inverted': over }"
	>
		<span class="flex min-w-0 items-center gap-2" :class="{ 'text-muted': dim, 'pl-6': !icon }"
			><UIcon v-if="icon" :name="icon" class="size-4 flex-none" /><span class="truncate">{{ label }}</span></span
		>
		<small v-if="count != null" :class="{ 'font-semibold text-default': strong }">{{ count }}</small>
	</UButton>
</template>

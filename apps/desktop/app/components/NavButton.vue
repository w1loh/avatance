<script setup lang="ts">
defineProps<{
	label: string
	icon?: string
	image?: string | null
	blur?: boolean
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
		<span class="flex min-w-0 items-center gap-2" :class="{ 'text-muted': dim, 'pl-6': !icon && !image }"
			><span v-if="image" class="-mx-0.5 size-5 flex-none overflow-hidden rounded-xs"
				><img
					:src="image"
					alt=""
					loading="lazy"
					draggable="false"
					class="size-full object-cover"
					:class="{ 'blur-[3px]': blur }" /></span
			><UIcon v-else-if="icon" :name="icon" class="size-4 flex-none" /><span class="truncate">{{
				label
			}}</span></span
		>
		<small v-if="count != null" :class="{ 'font-semibold text-default': strong }">{{ count }}</small>
	</UButton>
</template>

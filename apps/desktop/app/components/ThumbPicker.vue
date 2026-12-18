<script setup lang="ts">
defineProps<{ src: string | null; blur?: boolean; icon?: string; label?: string }>()
defineEmits<{ choose: [file: File] }>()
</script>

<template>
	<label class="thumb" :class="{ none: !src, blur }"
		><img v-if="src" :src="src" alt="" /><template v-else
			><UIcon v-if="icon" :name="icon" /><span v-if="label">{{ label }}</span></template
		><ImageInput @choose="$emit('choose', $event)"
	/></label>
</template>

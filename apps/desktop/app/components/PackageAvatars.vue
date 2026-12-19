<script setup lang="ts">
defineProps<{ avatars: string[]; tip: string; hints: string[] }>()
const emit = defineEmits<{ change: [avatars: string[]] }>()
const { avatarNames } = useSync()
</script>

<template>
	<div class="props">
		<FieldRow inline label="対応アバター" :tip
			><TagInput
				variant="ghost"
				:model-value="avatars"
				label="対応アバター"
				:suggestions="avatarNames"
				@update:model-value="emit('change', $event)"
		/></FieldRow>
		<FieldRow v-if="hints.length" inline label="候補" :tip="AVATAR_HINT_TIP"
			><HintButtons :items="hints" all @add="emit('change', [...avatars, ...$event])"
		/></FieldRow>
	</div>
</template>

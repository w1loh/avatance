<script setup lang="ts">
const props = defineProps<{ title: string; name?: string; busy?: boolean }>()
const emit = defineEmits<{ save: [name: string]; close: [] }>()
const text = ref(props.name ?? "")
</script>

<template>
	<BaseModal :title="title" @close="emit('close')">
		<form id="set-name-form" class="form" @submit.prevent="emit('save', text.trim())">
			<FieldRow label="名前"><UInput v-model="text" required maxlength="200" autofocus /></FieldRow>
		</form>
		<template #footer>
			<UButton @click="emit('close')">キャンセル</UButton>
			<UButton
				icon="i-lucide-save"
				class="ml-auto"
				variant="solid"
				type="submit"
				form="set-name-form"
				:loading="busy"
				>保存</UButton
			>
		</template>
	</BaseModal>
</template>

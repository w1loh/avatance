<script setup lang="ts">
const props = defineProps<{ title: string; width?: string; hold?: boolean }>()
const emit = defineEmits<{ close: [] }>()
const { push, pop } = useModals()
const id = Symbol()
const HOLD_MIN = 320
let panel: HTMLElement | null = null

const content = {
	"aria-describedby": undefined,
	onOpenAutoFocus(event: Event) {
		event.preventDefault()
		panel = event.target as HTMLElement
		applyHold()
		;(panel.querySelector<HTMLElement>("[autofocus]") ?? panel).focus()
	},
	onEscapeKeyDown(event: KeyboardEvent) {
		if (isComposing(event)) event.preventDefault()
	},
	onPointerDownOutside(event: CustomEvent<{ originalEvent: PointerEvent }>) {
		if (!(event.detail.originalEvent.target as Element).closest("[data-slot=overlay]")) event.preventDefault()
	},
}
function applyHold() {
	if (panel) panel.style.minHeight = props.hold ? `${Math.max(panel.offsetHeight, HOLD_MIN)}px` : ""
}
watch(() => props.hold, applyHold, { flush: "post" })
onMounted(() => push(id))
onBeforeUnmount(() => pop(id))
</script>

<template>
	<UModal
		open
		:title="title"
		:content="content"
		:transition="false"
		:ui="{ content: width ?? 'max-w-120' }"
		@update:open="!$event && emit('close')"
	>
		<template #body><slot /></template>
		<template v-if="$slots.footer" #footer><slot name="footer" /></template>
	</UModal>
</template>

<script setup lang="ts">
const props = defineProps<{ title: string; width?: number | "full"; hold?: boolean }>()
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
const sized = computed(() => ({
	...content,
	style: { "--width": props.width === "full" ? 9999 : (props.width ?? 480) },
}))
function applyHold() {
	if (panel) panel.style.minHeight = props.hold ? `${Math.max(panel.offsetHeight, HOLD_MIN)}px` : ""
}
watch(() => props.hold, applyHold, { flush: "post" })
onMounted(() => push(id))
onBeforeUnmount(() => pop(id))
</script>

<template>
	<UModal open :title="title" :content="sized" :transition="false" @update:open="!$event && emit('close')">
		<template #body><slot /></template>
		<template v-if="$slots.footer" #footer><slot name="footer" /></template>
	</UModal>
</template>

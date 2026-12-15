<script lang="ts">
const icons = {
	cloud: '<path d="M12 21v-8m-7 3.748A7 7 0 1 1 15.71 9h1.79a4.5 4.5 0 0 1 1.5 8.742M9 18l3 3l3-3"/>',
	down: '<path d="m6 9l6 6l6-6"/>',
	search: '<path d="m21 21l-4.34-4.34"/><circle cx="11" cy="11" r="8"/>',
	refresh:
		'<path d="M3 12a9 9 0 0 1 9-9a9.75 9.75 0 0 1 6.74 2.74L21 8"/><path d="M21 3v5h-5m5 4a9 9 0 0 1-9 9a9.75 9.75 0 0 1-6.74-2.74L3 16"/><path d="M8 16H3v5"/>',
	plus: '<circle cx="12" cy="12" r="10"/><path d="M8 12h8m-4-4v8"/>',
	minus: '<circle cx="12" cy="12" r="10"/><path d="M8 12h8"/>',
	up: '<circle cx="12" cy="12" r="10"/><path d="m16 12l-4-4l-4 4m4 4V8"/>',
	more: '<circle cx="12" cy="12" r="1"/><circle cx="19" cy="12" r="1"/><circle cx="5" cy="12" r="1"/>',
	heart: '<path d="M2 9.5a5.5 5.5 0 0 1 9.591-3.676a.56.56 0 0 0 .818 0A5.49 5.49 0 0 1 22 9.5c0 2.29-1.5 4-3 5.5l-5.492 5.313a2 2 0 0 1-3 .019L5 15c-1.5-1.5-3-3.2-3-5.5"/><path d="M3.22 13H9.5l.5-1l2 4.5l2-7l1.5 3.5h5.27"/>',
	inbox: '<path d="M22 12h-6l-2 3h-4l-2-3H2"/><path d="M5.45 5.11L2 12v6a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2v-6l-3.45-6.89A2 2 0 0 0 16.76 4H7.24a2 2 0 0 0-1.79 1.11"/>',
	pack: '<path d="M12 22V12m4 5h6m-3-3v6m2-9.465V8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.729l7 4a2 2 0 0 0 2 .001l1.675-.955"/><path d="M3.29 7L12 12l8.71-5M7.5 4.27l8.997 5.148"/>',
	check: '<path d="M20 6L9 17l-5-5"/>',
}
</script>

<script setup lang="ts">
defineProps<{ name: keyof typeof icons }>()
</script>

<template>
	<svg
		class="icon"
		viewBox="0 0 24 24"
		fill="none"
		stroke="currentcolor"
		stroke-width="2"
		stroke-linecap="round"
		stroke-linejoin="round"
		aria-hidden="true"
		v-html="icons[name]"
	/>
</template>
